import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { encrypt, verifyState } from "@/lib/crypto";
import { GBP_SCOPE, appUrl } from "@/lib/env";
import { GoogleGbpClient } from "@/lib/gbp/google";
import { currentUser } from "@/lib/session";
import { syncLocation } from "@/lib/sync";

/** OAuth callback: store the encrypted refresh token and import locations. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const state = verifyState(sp.get("state") ?? "");
  const user = await currentUser();
  const jar = await cookies();
  const nonce = jar.get("gbp_oauth_nonce")?.value;
  jar.delete("gbp_oauth_nonce");
  if (!state || !user || state.userId !== user.id || state.nonce !== nonce) {
    return NextResponse.json({ error: "Invalid OAuth state" }, { status: 400 });
  }
  const back = (q: string) => NextResponse.redirect(`${appUrl()}/clients/${state.clientId}?${q}`);
  if (sp.get("error")) return back(`error=${encodeURIComponent(sp.get("error")!)}`);

  const client = await db.client.findFirst({ where: { id: state.clientId, agencyId: user.agencyId } });
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: sp.get("code") ?? "",
      client_id: process.env.AUTH_GOOGLE_ID ?? "",
      client_secret: process.env.AUTH_GOOGLE_SECRET ?? "",
      redirect_uri: `${appUrl()}/api/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  const tok = (await tokenRes.json()) as { access_token?: string; refresh_token?: string; scope?: string; id_token?: string; error_description?: string };
  if (!tokenRes.ok || !tok.access_token) return back(`error=${encodeURIComponent(tok.error_description ?? "token exchange failed")}`);
  if (!tok.scope?.includes(GBP_SCOPE)) return back("error=business.manage%20scope%20was%20not%20granted");
  if (!tok.refresh_token) return back("error=Google%20did%20not%20return%20a%20refresh%20token%20(remove%20app%20access%20and%20retry)");

  const info = (await (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${tok.access_token}` } })).json()) as { email?: string };
  const googleEmail = info.email ?? "unknown";
  const encryptedRefreshToken = encrypt(tok.refresh_token);
  const connection = await db.googleConnection.upsert({
    where: { clientId_googleEmail: { clientId: client.id, googleEmail } },
    create: { clientId: client.id, googleEmail, encryptedRefreshToken, scope: tok.scope, status: "ACTIVE" },
    update: { encryptedRefreshToken, scope: tok.scope, status: "ACTIVE", lastError: null },
  });

  let imported = 0;
  try {
    const gbp = new GoogleGbpClient(encryptedRefreshToken);
    for (const account of await gbp.listAccounts()) {
      for (const loc of await gbp.listLocations(account.name)) {
        const saved = await db.location.upsert({
          where: { googleAccountName_googleLocationName: { googleAccountName: account.name, googleLocationName: loc.name } },
          create: { clientId: client.id, connectionId: connection.id, googleAccountName: account.name, googleLocationName: loc.name, title: loc.title, address: loc.address, mapsUri: loc.mapsUri },
          update: { connectionId: connection.id, title: loc.title, address: loc.address, mapsUri: loc.mapsUri },
        });
        await db.automationRule.upsert({ where: { locationId: saved.id }, create: { locationId: saved.id, signOff: `Team ${client.name}`, autoReply: false }, update: {} });
        imported++;
      }
    }
    await db.activity.create({ data: { agencyId: user.agencyId, clientId: client.id, type: "CONNECTED", message: `Google account ${googleEmail} connected for ${client.name} (${imported} locations)` } });
    // First sync (auto-reply is OFF by default for new locations, so this only drafts).
    const locs = await db.location.findMany({ where: { connectionId: connection.id } });
    for (const l of locs) await syncLocation(l.id);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db.googleConnection.update({ where: { id: connection.id }, data: { status: "ERROR", lastError: msg } });
    return back(`error=${encodeURIComponent(msg)}`);
  }
  return back(`connected=${imported}`);
}

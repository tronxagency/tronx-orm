import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { encrypt, verifyState } from "@/lib/crypto";
import { GBP_SCOPE, appUrl } from "@/lib/env";
import { refreshConnectionLocations } from "@/lib/gbp/connections";
import { canEdit, realUser } from "@/lib/session";
import { syncLocation } from "@/lib/sync";

export const maxDuration = 300;

/**
 * OAuth callback: store the encrypted refresh token on the agency, pull the live
 * accounts → locations list, and read reviews for locations already attached to clients.
 * Nothing is ever posted to Google here.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const state = verifyState(sp.get("state") ?? "");
  const user = await realUser();
  const jar = await cookies();
  const nonce = jar.get("gbp_oauth_nonce")?.value;
  jar.delete("gbp_oauth_nonce");
  if (!state || !user || !canEdit(user) || state.userId !== user.id || state.nonce !== nonce) {
    return NextResponse.json({ error: "Invalid OAuth state — start again from /admin" }, { status: 400 });
  }
  const back = (q: string) => NextResponse.redirect(`${appUrl()}/admin${state.back === "onboard" ? "/onboard" : ""}?${q}`);
  if (sp.get("error")) return back(`error=${encodeURIComponent(sp.get("error")!)}`);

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
  const tok = (await tokenRes.json()) as { access_token?: string; refresh_token?: string; scope?: string; error_description?: string };
  if (!tokenRes.ok || !tok.access_token) return back(`error=${encodeURIComponent(tok.error_description ?? "token exchange failed")}`);
  if (!tok.scope?.includes(GBP_SCOPE)) return back("error=business.manage%20scope%20was%20not%20granted");
  if (!tok.refresh_token) return back("error=Google%20did%20not%20return%20a%20refresh%20token%20(remove%20app%20access%20and%20retry)");

  const info = (await (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${tok.access_token}` } })).json()) as { email?: string };
  const googleEmail = (info.email ?? "unknown").toLowerCase();
  const encryptedRefreshToken = encrypt(tok.refresh_token);
  const connection = await db.googleConnection.upsert({
    where: { agencyId_googleEmail: { agencyId: user.agencyId, googleEmail } },
    create: { agencyId: user.agencyId, googleEmail, encryptedRefreshToken, scope: tok.scope, status: "ACTIVE" },
    update: { encryptedRefreshToken, scope: tok.scope, status: "ACTIVE", lastError: null },
  });

  let found = 0;
  try {
    found = (await refreshConnectionLocations(connection.id)).length;
    await db.activity.create({ data: { agencyId: user.agencyId, type: "CONNECTED", message: `Google account ${googleEmail} connected (${found} locations visible)` } });
    // Read-only review sync for locations already attached to clients (time-boxed).
    const started = Date.now();
    const locs = await db.location.findMany({ where: { connectionId: connection.id, client: { status: "ACTIVE" } }, select: { id: true } });
    for (const l of locs) {
      if (Date.now() - started > 200_000) break;
      await syncLocation(l.id);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return back(`error=${encodeURIComponent(msg.slice(0, 300))}`);
  }
  return back(`connected=${found}&email=${encodeURIComponent(googleEmail)}`);
}

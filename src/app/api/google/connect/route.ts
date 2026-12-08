import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { signState } from "@/lib/crypto";
import { GBP_SCOPE, GOOGLE_CONFIGURED, appUrl } from "@/lib/env";
import { canEdit, currentUser } from "@/lib/session";

/** Start the per-client "Connect Google Business account" OAuth flow. */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user || !canEdit(user)) return NextResponse.redirect(new URL("/login", req.url));
  if (!GOOGLE_CONFIGURED) return NextResponse.json({ error: "Google OAuth is not configured" }, { status: 500 });
  const clientId = req.nextUrl.searchParams.get("client") ?? "";
  const client = await db.client.findFirst({ where: { id: clientId, agencyId: user.agencyId } });
  if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });

  const nonce = randomBytes(16).toString("hex");
  (await cookies()).set("gbp_oauth_nonce", nonce, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 900, path: "/" });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: process.env.AUTH_GOOGLE_ID!,
    redirect_uri: `${appUrl()}/api/google/callback`,
    response_type: "code",
    scope: `openid email ${GBP_SCOPE}`,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state: signState({ clientId: client.id, userId: user.id, nonce }),
  }).toString();
  return NextResponse.redirect(url);
}

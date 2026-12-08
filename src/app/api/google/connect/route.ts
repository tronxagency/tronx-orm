import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { signState } from "@/lib/crypto";
import { GBP_SCOPE, GOOGLE_CONFIGURED, appUrl } from "@/lib/env";
import { canEdit, currentUser } from "@/lib/session";

/**
 * Start the agency-level "Connect Google Business account" OAuth flow (owner/manager).
 * One Google login (e.g. tronx.agency@gmail.com with owner/manager access) exposes every
 * GBP location it can manage; clients are then onboarded from that list in /admin.
 */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user || !canEdit(user)) return NextResponse.redirect(new URL("/login", req.url));
  if (!GOOGLE_CONFIGURED) return NextResponse.json({ error: "Google OAuth is not configured" }, { status: 500 });
  if (user.viewingAs) return NextResponse.redirect(new URL("/admin", req.url));
  const back = req.nextUrl.searchParams.get("back") === "onboard" ? "onboard" : "admin";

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
    state: signState({ back, userId: user.id, nonce }),
  }).toString();
  return NextResponse.redirect(url);
}

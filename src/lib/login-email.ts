import { db } from "./db";
import { appUrl } from "./env";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(s: string | null | undefined): string | null {
  const e = (s ?? "").trim().toLowerCase();
  return e ? e : null;
}

export function isValidEmail(e: string): boolean {
  return EMAIL_RE.test(e) && e.length <= 160 && !e.endsWith("@tronx-orm");
}

export class LoginEmailError extends Error {}

/** The CLIENT login that a client's login email attaches to (its own, or the first member's for a brand group). */
export async function primaryClientLogin(clientId: string) {
  const own = await db.user.findFirst({ where: { clientId, role: "CLIENT" }, orderBy: { createdAt: "asc" } });
  if (own) return own;
  return db.user.findFirst({ where: { role: "CLIENT", client: { mergedIntoId: clientId } }, orderBy: { createdAt: "asc" } });
}

/**
 * Make `email` a sign-in alias for the client's existing login (same password).
 * null clears the alias. Refuses an email already used by any other login.
 */
export async function setClientLoginEmail(agencyId: string, clientId: string, emailRaw: string | null) {
  const email = normalizeEmail(emailRaw);
  if (email && !isValidEmail(email)) throw new LoginEmailError("That email doesn't look valid.");
  const client = await db.client.findFirst({ where: { id: clientId, agencyId } });
  if (!client) throw new LoginEmailError("Client not found.");
  const user = await primaryClientLogin(client.id);
  if (!user && email) throw new LoginEmailError("This client has no portal login yet. Create one first.");
  if (email && user) {
    const clash = await db.user.findFirst({ where: { OR: [{ email }, { loginEmail: email }], NOT: { id: user.id } } });
    if (clash) throw new LoginEmailError("That email is already used by another login.");
  }
  await db.client.update({ where: { id: client.id }, data: { contactEmail: email } });
  if (user && user.loginEmail !== email) {
    await db.user.update({ where: { id: user.id }, data: { loginEmail: email } });
    await db.activity.create({
      data: { agencyId, clientId: client.id, type: "LOGIN_EMAIL", message: email ? `Login email set to ${email} (alias of ${user.email})` : `Login email removed from ${user.email}` },
    });
  }
  return { user, email };
}

/** Invite email text only — TronX ORM never sends it. Never includes a password. */
export function portalInvite(o: { clientName: string; slug: string; loginEmail: string | null; loginId: string; contactName?: string | null }) {
  const url = `${appUrl()}/p/${o.slug}/login`;
  const hi = o.contactName?.trim() ? `Hi ${o.contactName.trim().split(/\s+/)[0]},` : "Hello,";
  const subject = `Your ${o.clientName} Google reviews portal (TRONX)`;
  const body = [
    hi,
    "",
    `Your private TronX ORM portal for ${o.clientName} is ready. It shows your Google reviews, ratings, replies, negative-review alerts, insights, local rankings and monthly reports in one place.`,
    "",
    `Portal: ${url}`,
    `Sign in with: ${o.loginEmail ?? o.loginId}${o.loginEmail ? ` (or ${o.loginId})` : ""}`,
    "Password: we will share it with you separately. You can change it after signing in.",
    "",
    "Reply to this email if you have any trouble signing in.",
    "",
    "Team TRONX",
  ].join("\n");
  return { to: o.loginEmail, subject, body };
}

/** Resolve a sign-in identifier: login ID (<slug>@tronx-orm / staff email) first, then a client's login-email alias. */
export async function findLoginUser(loginRaw: string) {
  const login = (loginRaw ?? "").trim().toLowerCase();
  if (!login) return null;
  const byId = await db.user.findUnique({ where: { email: login }, include: { client: true } });
  if (byId) return byId;
  if (!login.includes("@")) return null;
  return db.user.findFirst({ where: { loginEmail: login }, include: { client: true } });
}

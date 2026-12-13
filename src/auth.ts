import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { db } from "@/lib/db";
import { GOOGLE_CONFIGURED } from "@/lib/env";
import { clientMayUsePortal } from "@/lib/portal-rules";
import { afterFailure, isLocked, normalizeLogin, verifyPassword } from "@/lib/passwords";

// Fixed hash so unknown logins cost the same time as wrong passwords (no user enumeration by timing).
const DUMMY_HASH = "$2b$10$CwTycUXWue0Thq9StjUM0uJ8y.2x3sO3K8R3Z0pP1zq9nqQJ0Y5eS";

/** Emails allowed to self-register as agency OWNER (comma separated). */
const ownerEmails = (process.env.AGENCY_OWNER_EMAILS ?? "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

async function defaultAgency() {
  return (
    (await db.agency.findFirst({ orderBy: { createdAt: "asc" } })) ??
    (await db.agency.create({ data: { name: process.env.AGENCY_NAME ?? "TRONX", slug: "tronx" } }))
  );
}

const providers = [];
// Email / password login for client users and agency staff.
providers.push(
  Credentials({
    id: "password",
    name: "Email and password",
    credentials: { email: { label: "Email or login ID", type: "text" }, password: { label: "Password", type: "password" }, portal: { label: "Portal", type: "text" } },
    async authorize(creds) {
      const login = normalizeLogin(String(creds?.email ?? ""));
      const password = String(creds?.password ?? "");
      if (!login || !password) return null;
      // A login ID (<slug>@tronx-orm) or the client's own email (login alias): same password.
      const user =
        (await db.user.findUnique({ where: { email: login }, include: { client: true } })) ??
        (login.includes("@") ? await db.user.findFirst({ where: { loginEmail: login }, include: { client: true } }) : null);
      if (!user || !user.passwordHash || user.disabled || user.client?.status === "DISABLED") {
        await verifyPassword(password, DUMMY_HASH).catch(() => false);
        return null;
      }
      if (isLocked(user)) return null;
      // Portal-scoped login: a client login only works on its own portal (/p/<slug>/login).
      const portal = String(creds?.portal ?? "").trim().toLowerCase();
      if (user.role === "CLIENT" && portal) {
        const group = user.client?.mergedIntoId ? await db.client.findUnique({ where: { id: user.client.mergedIntoId } }) : null;
        if (!clientMayUsePortal(user.client, group, portal)) {
          await verifyPassword(password, DUMMY_HASH).catch(() => false);
          return null;
        }
      }
      if (!(await verifyPassword(password, user.passwordHash))) {
        await db.user.update({ where: { id: user.id }, data: afterFailure(user) });
        return null;
      }
      await db.user.update({ where: { id: user.id }, data: { failedAttempts: 0, lockedUntil: null, lastLogin: new Date() } });
      return { id: user.id, email: user.email, name: user.name };
    },
  }),
);
if (GOOGLE_CONFIGURED) providers.push(Google({ authorization: { params: { prompt: "select_account" } } }));


export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt" },
  pages: { signIn: "/login", error: "/login" },
  providers,
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider !== "google") return true;
      const email = user.email?.toLowerCase();
      if (!email) return false;
      const existing = await db.user.findUnique({ where: { email } });
      if (existing?.disabled) return false;
      if (existing) {
        await db.user.update({ where: { id: existing.id }, data: { lastLogin: new Date(), name: existing.name ?? user.name, image: user.image } });
        return true;
      }
      // First ever user, or an allow-listed owner email, becomes an OWNER.
      const count = await db.user.count({ where: { role: "OWNER" } });
      if (ownerEmails.includes(email) || (count === 0 && ownerEmails.length === 0)) {
        const agency = await defaultAgency();
        await db.user.create({ data: { email, name: user.name, image: user.image, role: "OWNER", agencyId: agency.id, lastLogin: new Date() } });
        return true;
      }
      return "/login?error=NotInvited";
    },
    async jwt({ token, user }) {
      if (user?.email) {
        const dbUser = await db.user.findUnique({ where: { email: user.email.toLowerCase() } });
        if (dbUser) token.uid = dbUser.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (token.uid && session.user) (session.user as { id?: string }).id = token.uid as string;
      return session;
    },
  },
});

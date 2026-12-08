import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { db } from "@/lib/db";
import { DEMO_MODE, GOOGLE_CONFIGURED } from "@/lib/env";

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
if (GOOGLE_CONFIGURED) providers.push(Google({ authorization: { params: { prompt: "select_account" } } }));
if (DEMO_MODE)
  providers.push(
    Credentials({
      id: "demo",
      name: "Demo",
      credentials: { as: { label: "Sign in as", type: "text" } },
      async authorize(creds) {
        const email = creds?.as === "client" ? "client.demo@tronx.agency" : "demo@tronx.agency";
        const user = await db.user.findUnique({ where: { email } });
        return user ? { id: user.id, email: user.email, name: user.name } : null;
      },
    }),
  );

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
      if (existing) {
        await db.user.update({ where: { id: existing.id }, data: { lastLogin: new Date(), name: existing.name ?? user.name, image: user.image } });
        return true;
      }
      // First ever user, or an allow-listed owner email, becomes an OWNER.
      const count = await db.user.count({ where: { isDemo: false } });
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

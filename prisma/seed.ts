/**
 * Bootstrap (idempotent, safe to run on every build). Creates ONLY:
 *  - the agency
 *  - OWNER users for AGENCY_OWNER_EMAILS (Google sign-in)
 *  - the email/password agency admin from ADMIN_LOGIN_EMAIL + ADMIN_PASSWORD_HASH(_B64) (bcrypt hash, never plain)
 * No sample clients, locations or reviews — all data comes from Google Business Profile.
 * Existing users are never overwritten (so a changed admin password stays).
 */
import "dotenv/config";
import { db } from "../src/lib/db";

async function main() {
  const agency =
    (await db.agency.findFirst({ orderBy: { createdAt: "asc" } })) ??
    (await db.agency.create({ data: { name: process.env.AGENCY_NAME ?? "TRONX — TronX Ai Smart Consultancy", slug: "tronx" } }));

  const owners = (process.env.AGENCY_OWNER_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  for (const email of owners) {
    if (!(await db.user.findUnique({ where: { email } }))) {
      await db.user.create({ data: { email, name: "Tron X", role: "OWNER", agencyId: agency.id } });
      console.log(`Created owner ${email} (Google sign-in)`);
    }
  }

  const adminEmail = (process.env.ADMIN_LOGIN_EMAIL ?? "").trim().toLowerCase();
  // Hash may be given raw or base64-encoded (avoids `$` mangling in env files).
  const adminHash = process.env.ADMIN_PASSWORD_HASH || Buffer.from(process.env.ADMIN_PASSWORD_HASH_B64 ?? "", "base64").toString("utf8");
  if (adminEmail && /^\$2[aby]\$/.test(adminHash) && !(await db.user.findUnique({ where: { email: adminEmail } }))) {
    await db.user.create({ data: { email: adminEmail, name: "TRONX Admin", role: "OWNER", agencyId: agency.id, passwordHash: adminHash, passwordChangedAt: new Date() } });
    console.log(`Created agency admin ${adminEmail} (email/password)`);
  }
  console.log("Bootstrap done.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());

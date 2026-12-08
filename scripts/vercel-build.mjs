// Build entry for Vercel (vercel.json buildCommand).
//  - DATABASE_URL=postgres…  → switch Prisma to Postgres, push schema, seed demo data
//    only if the DB is empty and DEMO_MODE=true, then build.
//  - no DATABASE_URL         → DEMO-ONLY fallback: bake a seeded SQLite file into the
//    deployment (copied to /tmp at runtime; changes are ephemeral per instance).
import { execSync } from "node:child_process";

const run = (cmd, env = {}) => execSync(cmd, { stdio: "inherit", env: { ...process.env, ...env } });
const url = process.env.DATABASE_URL ?? "";

if (url.startsWith("postgres")) {
  console.log("▶ Postgres build");
  run("node scripts/use-postgres.mjs");
  run("npx prisma generate");
  run("npx prisma db push");
  // Demo data only when DEMO_MODE; client logins (CLIENT_LOGINS_SEED, bcrypt hashes) are created once either way.
  run(process.env.DEMO_MODE === "true" ? "npx tsx prisma/seed.ts --if-empty" : "npx tsx prisma/seed.ts --logins-only");
} else {
  console.log("▶ No Postgres DATABASE_URL — building DEMO-ONLY SQLite snapshot");
  // VERCEL="" so src/lib/db.ts writes to prisma/demo.db (not the runtime /tmp copy)
  const demo = { DATABASE_URL: "file:./prisma/demo.db", VERCEL: "" };
  run("npx prisma generate", demo);
  run("npx prisma db push", demo);
  run("npx tsx prisma/seed.ts", demo);
}
run("npx next build");

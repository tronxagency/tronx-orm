// Build entry for Vercel (vercel.json buildCommand). LIVE ONLY: requires Postgres.
// Switch Prisma to Postgres, push the schema, bootstrap the agency + owner/admin
// accounts (no sample data), then build.
import { execSync } from "node:child_process";

const run = (cmd, env = {}) => execSync(cmd, { stdio: "inherit", env: { ...process.env, ...env } });
// Schema push / bootstrap over the direct (unpooled) Neon connection when available.
const direct = process.env.DATABASE_URL_UNPOOLED ? { DATABASE_URL: process.env.DATABASE_URL_UNPOOLED } : {};
if (!(process.env.DATABASE_URL ?? "").startsWith("postgres")) {
  console.error("✖ DATABASE_URL must point to Postgres (Neon). Refusing to build without a real database.");
  process.exit(1);
}
run("node scripts/use-postgres.mjs");
run("npx prisma generate");
run("npx prisma db push", direct);
run("npx tsx prisma/seed.ts", direct);
run("npx next build");

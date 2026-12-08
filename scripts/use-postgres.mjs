// Switch the Prisma datasource provider to PostgreSQL (for Vercel / production).
// Usage: node scripts/use-postgres.mjs  (then: npx prisma generate && npx prisma db push)
import { readFileSync, writeFileSync } from "node:fs";

const p = new URL("../prisma/schema.prisma", import.meta.url);
const s = readFileSync(p, "utf8");
const out = s.replace(/datasource db \{\s*provider = "sqlite"/, 'datasource db {\n  provider = "postgresql"');
if (out === s) console.log("Provider already postgresql (or not sqlite) — nothing changed.");
else {
  writeFileSync(p, out);
  console.log("prisma/schema.prisma now uses postgresql.");
}

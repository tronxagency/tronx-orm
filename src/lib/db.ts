import { copyFileSync, existsSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaPg } from "@prisma/adapter-pg";

/**
 * On Vercel without Postgres the build bakes a seeded SQLite snapshot
 * (prisma/demo.db). The deployment filesystem is read-only, so copy it to /tmp.
 * Demo-only: writes live per server instance and reset on cold start.
 */
function sqliteUrl(url: string | undefined) {
  if (!process.env.VERCEL) return url ?? "file:./prisma/dev.db";
  const tmp = "/tmp/tronx-orm-demo.db";
  if (!existsSync(tmp)) copyFileSync(path.join(process.cwd(), "prisma", "demo.db"), tmp);
  return `file:${tmp}`;
}

function makeClient() {
  const url = process.env.DATABASE_URL;
  const adapter = url?.startsWith("postgres")
    ? new PrismaPg({ connectionString: url })
    : new PrismaBetterSqlite3({ url: sqliteUrl(url) });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof makeClient> };
export const db = globalForPrisma.prisma ?? makeClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

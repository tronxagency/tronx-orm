import { db } from "./db";
import { ensureClientDashboard } from "./client-dashboard";
import { normalizeLogin } from "./passwords";

/**
 * CLIENT_LOGINS_SEED = JSON array of { client, login, passwordHash } where passwordHash is a
 * bcrypt hash (never a plain password). Applied at build / first run so logins survive
 * restarts on the demo database and are created once in Postgres.
 * Existing users are NEVER overwritten (a client's changed password stays).
 */
export interface SeedEntry {
  client: string;
  login: string;
  passwordHash: string;
  name?: string;
}

export function parseSeed(raw: string | undefined): SeedEntry[] {
  if (!raw) return [];
  try {
    // Accepts raw JSON or base64(JSON) (base64 avoids `$` / quote mangling in env files).
    const text = raw.trim().startsWith("[") ? raw : Buffer.from(raw.trim(), "base64").toString("utf8");
    const arr = JSON.parse(text) as SeedEntry[];
    return Array.isArray(arr) ? arr.filter((e) => e?.client && e?.login && /^\$2[aby]\$/.test(e?.passwordHash ?? "")) : [];
  } catch {
    return [];
  }
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

export async function applyClientLoginSeed(raw = process.env.CLIENT_LOGINS_SEED) {
  const entries = parseSeed(raw);
  let created = 0;
  for (const e of entries) {
    const clients = await db.client.findMany();
    const client = clients.find((c) => norm(c.name) === norm(e.client));
    if (!client) {
      console.warn(`Seed login ${e.login}: client "${e.client}" not found, skipped.`);
      continue;
    }
    const login = normalizeLogin(e.login);
    let user = await db.user.findUnique({ where: { email: login } });
    if (!user) {
      user = await db.user.create({
        data: { email: login, name: `${client.name} (client login)`, role: "CLIENT", agencyId: client.agencyId, clientId: client.id, passwordHash: e.passwordHash, passwordChangedAt: new Date() },
      });
      created++;
    }
    await ensureClientDashboard(user);
  }
  console.log(`Client login seed: ${entries.length} entries, ${created} created.`);
  return created;
}

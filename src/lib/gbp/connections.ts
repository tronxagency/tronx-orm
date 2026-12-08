import { db } from "@/lib/db";
import { gbpClientForConnection } from "./index";
import type { GbpLocation } from "./types";

export interface CachedLocation extends GbpLocation {
  accountName: string; // accounts/{id}
  accountDisplayName: string;
}

export interface AvailableLocation extends CachedLocation {
  connectionId: string;
  googleEmail: string;
  assignedTo?: { clientId: string; clientName: string; locationId: string };
}

export function parseCache(raw: string | null | undefined): CachedLocation[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? (v as CachedLocation[]) : [];
  } catch {
    return [];
  }
}

/** Live pull of accounts → locations for one Google connection; stores a snapshot for the pickers. */
export async function refreshConnectionLocations(connectionId: string): Promise<CachedLocation[]> {
  const conn = await db.googleConnection.findUniqueOrThrow({ where: { id: connectionId } });
  try {
    const gbp = gbpClientForConnection(conn);
    const seen = new Set<string>();
    const out: CachedLocation[] = [];
    for (const account of await gbp.listAccounts()) {
      for (const loc of await gbp.listLocations(account.name)) {
        if (seen.has(loc.name)) continue;
        seen.add(loc.name);
        out.push({ ...loc, accountName: account.name, accountDisplayName: account.accountName });
      }
    }
    out.sort((a, b) => a.title.localeCompare(b.title));
    await db.googleConnection.update({ where: { id: conn.id }, data: { locationsCache: JSON.stringify(out), locationsCachedAt: new Date(), status: "ACTIVE", lastError: null } });
    // Keep already-imported locations' metadata fresh.
    for (const l of out) {
      await db.location.updateMany({
        where: { googleLocationName: l.name, client: { agencyId: conn.agencyId } },
        data: { title: l.title, address: l.address ?? null, mapsUri: l.mapsUri ?? null, placeId: l.placeId ?? null, googleAccountName: l.accountName, accountDisplayName: l.accountDisplayName, connectionId: conn.id, primaryCategory: l.primaryCategory ?? null, primaryCategoryName: l.primaryCategoryName ?? null },
      });
    }
    return out;
  } catch (err) {
    await db.googleConnection.update({ where: { id: conn.id }, data: { status: "ERROR", lastError: err instanceof Error ? err.message : String(err) } });
    throw err;
  }
}

/** All locations visible through the agency's Google connections, marked with who they're assigned to. */
export async function availableLocations(agencyId: string): Promise<AvailableLocation[]> {
  const [conns, assigned] = await Promise.all([
    db.googleConnection.findMany({ where: { agencyId }, orderBy: { createdAt: "asc" } }),
    db.location.findMany({ where: { client: { agencyId } }, select: { id: true, googleLocationName: true, client: { select: { id: true, name: true } } } }),
  ]);
  const byName = new Map(assigned.map((l) => [l.googleLocationName, l]));
  const seen = new Set<string>();
  const out: AvailableLocation[] = [];
  for (const c of conns) {
    for (const l of parseCache(c.locationsCache)) {
      if (seen.has(l.name)) continue;
      seen.add(l.name);
      const a = byName.get(l.name);
      out.push({ ...l, connectionId: c.id, googleEmail: c.googleEmail, assignedTo: a ? { clientId: a.client.id, clientName: a.client.name, locationId: a.id } : undefined });
    }
  }
  return out;
}

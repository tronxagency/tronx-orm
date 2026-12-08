import { db } from "./db";
import { assignCategory } from "./client-meta";
import { uniqueSlug } from "./onboarding";

/**
 * Brand groups: several clients (one per GBP location) shown as ONE client portal with a
 * location switcher. Fully reversible: members keep their records (status MERGED,
 * mergedIntoId), locations remember homeClientId, and member logins keep working (they
 * resolve to the group). Ungroup moves everything back.
 */
export const BRAND_RULES: { brand: string; re: RegExp }[] = [
  { brand: "CMR Family Mall", re: /^cmr family mall/i },
  { brand: "CMR Legacy of Jewellery", re: /^cmr legacy of jewell?ery/i },
  { brand: "Russh Hospital", re: /russh (multi |super )?(speciality )?hospital/i },
  { brand: "Chandana Brothers", re: /^chandana brothers/i },
  { brand: "Sri Varaha Silks", re: /^sri varaha silks/i },
];

const firstWords = (name: string, n = 2) => name.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).slice(0, n).join(" ");

export async function groupCandidates(agencyId: string) {
  const clients = await db.client.findMany({ where: { agencyId, status: { not: "MERGED" }, isGroup: false }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const groups = await db.client.findMany({ where: { agencyId, isGroup: true }, select: { id: true, name: true } });
  const ruleBased = BRAND_RULES.map((r) => ({ brand: r.brand, members: clients.filter((c) => r.re.test(c.name)), existing: groups.find((g) => g.name === r.brand) }))
    .filter((g) => g.members.length >= (g.existing ? 1 : 2));
  // Weaker suggestions (shared leading words) — shown for a human decision, never auto-applied.
  const used = new Set(ruleBased.flatMap((g) => g.members.map((m) => m.id)));
  const byPrefix = new Map<string, { id: string; name: string }[]>();
  for (const c of clients) {
    if (used.has(c.id)) continue;
    const k = firstWords(c.name);
    if (k.length < 5) continue;
    byPrefix.set(k, [...(byPrefix.get(k) ?? []), c]);
  }
  const suggested = [...byPrefix.entries()].filter(([, m]) => m.length >= 2).map(([k, members]) => ({ brand: k.replace(/\b\w/g, (x) => x.toUpperCase()), members }));
  return { ruleBased, suggested };
}

export async function groupClients(agencyId: string, memberIds: string[], brand: string) {
  const members = await db.client.findMany({ where: { id: { in: memberIds }, agencyId, status: { not: "MERGED" }, isGroup: false }, include: { locations: { select: { id: true } } } });
  if (!members.length) throw new Error("No groupable clients");
  let group = await db.client.findFirst({ where: { agencyId, isGroup: true, name: brand } });
  if (!group) {
    const slugBase = brand.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const taken = await db.client.findFirst({ where: { agencyId, slug: slugBase } });
    group = await db.client.create({
      data: { agencyId, name: brand, slug: taken ? await uniqueSlug(agencyId, `${brand} group`) : slugBase, isGroup: true, contactEmail: members.find((m) => m.contactEmail)?.contactEmail ?? null },
    });
  }
  for (const m of members) {
    for (const l of m.locations) {
      const cur = await db.location.findUniqueOrThrow({ where: { id: l.id }, select: { homeClientId: true } });
      await db.location.update({ where: { id: l.id }, data: { clientId: group.id, homeClientId: cur.homeClientId ?? m.id } });
    }
    await db.client.update({ where: { id: m.id }, data: { status: "MERGED", mergedIntoId: group.id } });
  }
  await assignCategory(group.id);
  await db.activity.create({ data: { agencyId, clientId: group.id, type: "GROUPED", message: `Grouped ${members.length} client(s) into brand “${brand}” (reversible)` } });
  return group;
}

export async function ungroup(agencyId: string, groupId: string) {
  const group = await db.client.findFirstOrThrow({ where: { id: groupId, agencyId, isGroup: true }, include: { users: { select: { id: true } }, locations: { select: { id: true, homeClientId: true } } } });
  if (group.users.length) throw new Error("This group has its own logins. Delete or move them first (member logins are restored automatically).");
  for (const l of group.locations) {
    if (l.homeClientId) await db.location.update({ where: { id: l.id }, data: { clientId: l.homeClientId, homeClientId: null } });
  }
  await db.client.updateMany({ where: { mergedIntoId: group.id }, data: { status: "ACTIVE", mergedIntoId: null } });
  const left = await db.location.count({ where: { clientId: group.id } });
  if (left === 0) await db.client.delete({ where: { id: group.id } });
  await db.activity.create({ data: { agencyId, type: "UNGROUPED", message: `Ungrouped brand “${group.name}”` } });
}

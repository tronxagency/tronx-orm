import { db } from "./db";
import { assignCategory } from "./client-meta";
import { ensureClientDashboard } from "./client-dashboard";
import { generatePassword, hashPassword, normalizeLogin } from "./passwords";
import { slugify } from "./utils";
import { nextEnabledAt } from "./auto-publish";
import type { AvailableLocation } from "./gbp/connections";

export const TONES = ["friendly", "formal", "warm-elegant", "casual", "warm", "concise"] as const;
export type Tone = (typeof TONES)[number];

export interface ReplySettings {
  tone: Tone;
  signOff: string;
  ratings: number[]; // which star ratings get replies
  autoReply: boolean; // default OFF — the agency already replies via another process
}

export function defaultReplySettings(clientName: string): ReplySettings {
  return { tone: "friendly", signOff: `Team ${clientName}`, ratings: [1, 2, 3, 4, 5], autoReply: false };
}

export function ratingsCsv(r: number[]) {
  const v = [...new Set(r)].filter((n) => n >= 1 && n <= 5).sort();
  return v.length ? v.join(",") : "1,2,3,4,5";
}

/** Login ID scheme for generated client logins: <slug-without-dashes>@tronx-orm */
export function loginIdFor(name: string) {
  return `${slugify(name).replace(/-/g, "").slice(0, 40) || "client"}@tronx-orm`;
}

export async function uniqueSlug(agencyId: string, name: string) {
  const base = slugify(name) || "client";
  let slug = base;
  for (let i = 2; await db.client.findFirst({ where: { agencyId, slug } }); i++) slug = `${base}-${i}`;
  return slug;
}

export async function uniqueLogin(login: string) {
  const [local, domain] = normalizeLogin(login).split("@");
  let candidate = normalizeLogin(login);
  for (let i = 2; await db.user.findUnique({ where: { email: candidate } }); i++) candidate = `${local}${i}@${domain}`;
  return candidate;
}

/** Attach Google locations to a client (never posts anything; auto-reply stays as given, default OFF). */
export async function attachLocations(clientId: string, clientName: string, locs: AvailableLocation[], rs: ReplySettings) {
  const ids: string[] = [];
  for (const l of locs) {
    const saved = await db.location.upsert({
      where: { googleAccountName_googleLocationName: { googleAccountName: l.accountName, googleLocationName: l.name } },
      create: { clientId, connectionId: l.connectionId, googleAccountName: l.accountName, googleLocationName: l.name, title: l.title, address: l.address ?? null, mapsUri: l.mapsUri ?? null, placeId: l.placeId ?? null, accountDisplayName: l.accountDisplayName, primaryCategory: l.primaryCategory ?? null, primaryCategoryName: l.primaryCategoryName ?? null },
      update: { clientId, connectionId: l.connectionId, title: l.title, address: l.address ?? null, mapsUri: l.mapsUri ?? null, placeId: l.placeId ?? null, accountDisplayName: l.accountDisplayName, primaryCategory: l.primaryCategory ?? null, primaryCategoryName: l.primaryCategoryName ?? null },
    });
    const rule = { autoReply: rs.autoReply, tone: rs.tone, signOff: rs.signOff || `Team ${clientName}`, replyRatings: ratingsCsv(rs.ratings), autoPostRatings: ratingsCsv(rs.ratings) };
    const existing = await db.automationRule.findUnique({ where: { locationId: saved.id }, select: { autoReply: true, enabledAt: true } });
    const ruleWithCutoff = { ...rule, enabledAt: nextEnabledAt(existing, rule.autoReply) };
    await db.automationRule.upsert({ where: { locationId: saved.id }, create: { locationId: saved.id, ...ruleWithCutoff }, update: ruleWithCutoff });
    ids.push(saved.id);
  }
  await assignCategory(clientId);
  return ids;
}

export async function createClientLogin(agency: { agencyId: string }, client: { id: string; name: string; slug?: string }, login?: string) {
  // Default login ID: <client-slug>@tronx-orm (slugs are unique per agency).
  const email = await uniqueLogin(login?.trim() ? login : client.slug ? `${client.slug}@tronx-orm` : loginIdFor(client.name));
  const password = generatePassword();
  const user = await db.user.create({
    data: { email, name: `${client.name} (client login)`, role: "CLIENT", agencyId: agency.agencyId, clientId: client.id, passwordHash: await hashPassword(password), passwordChangedAt: new Date() },
  });
  await ensureClientDashboard(user);
  return { userId: user.id, login: email, password };
}

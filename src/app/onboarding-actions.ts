"use server";

import { assignCategory } from "@/lib/client-meta";
import { isCategory } from "@/lib/category";
import { groupClients, ungroup } from "@/lib/groups";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { LoginEmailError, setClientLoginEmail } from "@/lib/login-email";
import { db } from "@/lib/db";
import { availableLocations, refreshConnectionLocations } from "@/lib/gbp/connections";
import { TONES, attachLocations, createClientLogin, defaultReplySettings, uniqueSlug } from "@/lib/onboarding";
import { requireStaff } from "@/lib/session";
import { syncAll, syncLocation } from "@/lib/sync";

const optStr = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

const onboardSchema = z.object({
  name: z.string().trim().min(2).max(120),
  contactName: optStr(120),
  contactEmail: z.string().trim().max(160).optional().transform((v) => v || null).refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Contact email looks invalid"),
  contactPhone: optStr(40),
  industry: optStr(80),
  city: optStr(80),
  locationNames: z.array(z.string().regex(/^locations\/[\w-]+$/)).max(200),
  tone: z.enum(TONES),
  signOff: z.string().trim().min(2).max(80),
  ratings: z.array(z.number().int().min(1).max(5)).min(1),
  autoReply: z.boolean(),
  createLogin: z.boolean(),
  loginEmail: z.string().trim().max(120).optional(),
});
export type OnboardInput = z.input<typeof onboardSchema>;

export interface OnboardResult {
  ok: boolean;
  error?: string;
  clientId?: string;
  login?: string;
  password?: string;
  locations?: number;
  synced?: number;
  reviews?: number;
  syncErrors?: string[];
}

export async function onboardClientAction(input: OnboardInput): Promise<OnboardResult> {
  const staff = await requireStaff();
  const parsed = onboardSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => i.message).join("; ") };
  const v = parsed.data;
  const available = await availableLocations(staff.agencyId);
  const picked = available.filter((l) => v.locationNames.includes(l.name));
  const taken = picked.filter((l) => l.assignedTo);
  if (taken.length) return { ok: false, error: `Already assigned: ${taken.map((l) => `${l.title} → ${l.assignedTo!.clientName}`).join(", ")}` };
  if (picked.length !== v.locationNames.length) return { ok: false, error: "Some selected locations are no longer visible in the connected Google accounts. Refresh locations and retry." };

  const client = await db.client.create({
    data: { agencyId: staff.agencyId, name: v.name, slug: await uniqueSlug(staff.agencyId, v.name), contactName: v.contactName, contactEmail: v.contactEmail, contactPhone: v.contactPhone, industry: v.industry, city: v.city },
  });
  const locIds = await attachLocations(client.id, client.name, picked, { tone: v.tone, signOff: v.signOff, ratings: v.ratings, autoReply: v.autoReply });
  let login: { login: string; password: string } | undefined;
  if (v.createLogin) login = await createClientLogin({ agencyId: staff.agencyId }, client, v.loginEmail);
  await db.activity.create({ data: { agencyId: staff.agencyId, clientId: client.id, type: "CLIENT_CREATED", message: `Onboarded ${client.name} with ${locIds.length} location(s)${v.autoReply ? " — auto-reply ON" : ""}` } });

  // First read-only review sync (time-boxed; the rest continues via cron / Sync now).
  let synced = 0;
  let reviews = 0;
  const syncErrors: string[] = [];
  const started = Date.now();
  for (const id of locIds) {
    if (Date.now() - started > 150_000) break;
    const s = await syncLocation(id);
    synced++;
    reviews += s.fetched;
    if (s.error) syncErrors.push(`${s.title}: ${s.error}`);
  }
  revalidatePath("/admin");
  return { ok: true, clientId: client.id, login: login?.login, password: login?.password, locations: locIds.length, synced, reviews, syncErrors };
}

/** One client per unassigned GBP location. Auto-reply OFF, nothing posted, no logins created. */
export async function importAllLocationsAction(): Promise<{ created: number; skipped: number; synced: number; errors: string[] }> {
  const staff = await requireStaff();
  const available = (await availableLocations(staff.agencyId)).filter((l) => !l.assignedTo);
  const titleCount = new Map<string, number>();
  for (const l of available) titleCount.set(l.title, (titleCount.get(l.title) ?? 0) + 1);
  const created: string[] = [];
  for (const l of available) {
    const area = l.address?.split(",").slice(-3, -2)[0]?.trim();
    const name = (titleCount.get(l.title) ?? 0) > 1 && area ? `${l.title} · ${area}` : l.title;
    const client = await db.client.create({ data: { agencyId: staff.agencyId, name, slug: await uniqueSlug(staff.agencyId, name) } });
    const [locId] = await attachLocations(client.id, client.name, [l], defaultReplySettings(client.name));
    created.push(locId);
  }
  await db.activity.create({ data: { agencyId: staff.agencyId, type: "IMPORT", message: `Imported ${created.length} GBP location(s) as clients (auto-reply OFF)` } });
  const errors: string[] = [];
  let synced = 0;
  const started = Date.now();
  for (const id of created) {
    if (Date.now() - started > 200_000) break;
    const s = await syncLocation(id);
    synced++;
    if (s.error) errors.push(`${s.title}: ${s.error}`);
  }
  revalidatePath("/admin");
  return { created: created.length, skipped: 0, synced, errors: errors.slice(0, 20) };
}

export async function refreshLocationsAction(connectionId: string): Promise<{ ok: boolean; count?: number; error?: string }> {
  const staff = await requireStaff();
  await db.googleConnection.findFirstOrThrow({ where: { id: connectionId, agencyId: staff.agencyId } });
  try {
    const list = await refreshConnectionLocations(connectionId);
    revalidatePath("/admin", "layout");
    return { ok: true, count: list.length };
  } catch (err) {
    revalidatePath("/admin", "layout");
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function disconnectGoogleAction(connectionId: string) {
  const staff = await requireStaff();
  if (staff.role !== "OWNER") throw new Error("Only owners can disconnect Google accounts");
  await db.googleConnection.deleteMany({ where: { id: connectionId, agencyId: staff.agencyId } });
  revalidatePath("/admin");
}

export async function syncNowAction(): Promise<{ locations: number; remaining: number; reviews: number; errors: string[] }> {
  const staff = await requireStaff();
  const { results, remaining } = await syncAll(staff.agencyId, 200_000);
  revalidatePath("/", "layout");
  return { locations: results.length, remaining, reviews: results.reduce((a, r) => a + r.fetched, 0), errors: results.filter((r) => r.error).map((r) => `${r.title}: ${r.error}`).slice(0, 20) };
}

export async function resyncClientAction(clientId: string): Promise<{ locations: number; reviews: number; errors: string[] }> {
  const staff = await requireStaff();
  const locs = await db.location.findMany({ where: { clientId, client: { agencyId: staff.agencyId } }, select: { id: true } });
  let reviews = 0;
  const errors: string[] = [];
  for (const l of locs) {
    const s = await syncLocation(l.id);
    reviews += s.fetched;
    if (s.error) errors.push(`${s.title}: ${s.error}`);
  }
  revalidatePath("/", "layout");
  return { locations: locs.length, reviews, errors };
}

// ---- edit / disable / delete -----------------------------------------------
export async function updateClientAction(formData: FormData) {
  const staff = await requireStaff();
  const id = String(formData.get("clientId") ?? "");
  await db.client.findFirstOrThrow({ where: { id, agencyId: staff.agencyId } });
  const f = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const name = z.string().trim().min(2).max(120).parse(formData.get("name"));
  const contactEmail = f("contactEmail");
  const cat = f("category");
  const logoUrl = f("logoUrl");
  if (logoUrl && !/^https:\/\/\S+$/.test(logoUrl)) throw new Error("Logo URL must start with https://");
  const color = f("color");
  if (color && !/^#[0-9a-f]{6}$/i.test(color)) throw new Error("Brand colour must look like #7c3aed");
  await db.client.update({
    where: { id },
    data: {
      name, contactName: f("contactName"), contactPhone: f("contactPhone"), industry: f("industry"), city: f("city"), logoUrl,
      ...(color ? { color } : {}),
      ...(cat && cat !== "auto" && isCategory(cat) ? { category: cat, categorySource: "manual" } : {}),
      ...(cat === "auto" ? { categorySource: "name" } : {}),
    },
  });
  if (cat === "auto") await assignCategory(id);
  // Contact email doubles as the client's portal login email (alias of their existing login).
  let emailError: string | null = null;
  try {
    await setClientLoginEmail(staff.agencyId, id, contactEmail);
  } catch (e) {
    if (!(e instanceof LoginEmailError)) throw e;
    emailError = e.message;
  }
  revalidatePath(`/admin/clients/${id}`);
  if (emailError) redirect(`/admin/clients/${id}?error=email&m=${encodeURIComponent(emailError)}`);
  revalidatePath("/admin");
}

export async function setClientStatusAction(clientId: string, status: "ACTIVE" | "DISABLED") {
  const staff = await requireStaff();
  await db.client.updateMany({ where: { id: clientId, agencyId: staff.agencyId }, data: { status } });
  await db.activity.create({ data: { agencyId: staff.agencyId, clientId, type: "CLIENT_STATUS", message: `Client ${status === "DISABLED" ? "disabled (no sync, logins blocked)" : "re-enabled"}` } });
  revalidatePath(`/admin/clients/${clientId}`);
  revalidatePath("/admin");
}

export async function deleteClientAction(formData: FormData) {
  const staff = await requireStaff();
  if (staff.role !== "OWNER") throw new Error("Only owners can delete clients");
  const id = String(formData.get("clientId") ?? "");
  const client = await db.client.findFirstOrThrow({ where: { id, agencyId: staff.agencyId } });
  if (String(formData.get("confirm") ?? "").trim() !== client.name) redirect(`/admin/clients/${id}?error=confirm`);
  if (client.isGroup) redirect(`/admin/clients/${id}?error=group`);
  // Local data only (reviews, logins, dashboards). Nothing is changed on Google.
  await db.client.delete({ where: { id } });
  await db.activity.create({ data: { agencyId: staff.agencyId, type: "CLIENT_DELETED", message: `Client ${client.name} deleted (local data only)` } });
  redirect("/admin?deleted=1");
}

export async function attachLocationsAction(clientId: string, locationNames: string[]): Promise<{ ok: boolean; error?: string; added?: number }> {
  const staff = await requireStaff();
  const client = await db.client.findFirstOrThrow({ where: { id: clientId, agencyId: staff.agencyId }, include: { locations: { include: { rule: true }, take: 1 } } });
  const picked = (await availableLocations(staff.agencyId)).filter((l) => locationNames.includes(l.name));
  const taken = picked.filter((l) => l.assignedTo && l.assignedTo.clientId !== clientId);
  if (taken.length) return { ok: false, error: `Already assigned: ${taken.map((l) => `${l.title} → ${l.assignedTo!.clientName}`).join(", ")}` };
  const r = client.locations[0]?.rule;
  const rs = r ? { tone: (TONES as readonly string[]).includes(r.tone) ? (r.tone as (typeof TONES)[number]) : "friendly", signOff: r.signOff, ratings: r.replyRatings.split(",").map(Number), autoReply: false } : defaultReplySettings(client.name);
  const ids = await attachLocations(client.id, client.name, picked, rs);
  for (const id of ids.slice(0, 5)) await syncLocation(id);
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: true, added: ids.length };
}

export async function detachLocationAction(locationId: string) {
  const staff = await requireStaff();
  const loc = await db.location.findFirstOrThrow({ where: { id: locationId, client: { agencyId: staff.agencyId } } });
  await db.location.delete({ where: { id: loc.id } });
  revalidatePath(`/admin/clients/${loc.clientId}`);
}

// ---- categories & brand groups --------------------------------------------------
export async function reassignCategoriesAction() {
  const staff = await requireStaff();
  const clients = await db.client.findMany({ where: { agencyId: staff.agencyId, categorySource: { not: "manual" }, status: { not: "MERGED" } }, select: { id: true } });
  for (const c of clients) await assignCategory(c.id);
  revalidatePath("/admin");
}

export async function groupClientsAction(formData: FormData) {
  const staff = await requireStaff();
  const brand = z.string().trim().min(2).max(120).parse(formData.get("brand"));
  const ids = formData.getAll("member").map(String).filter(Boolean);
  if (ids.length < 1) throw new Error("Pick at least one client");
  await groupClients(staff.agencyId, ids, brand);
  revalidatePath("/admin");
}

export async function ungroupAction(groupId: string) {
  const staff = await requireStaff();
  await ungroup(staff.agencyId, groupId);
  revalidatePath("/admin");
  redirect("/admin?ungrouped=1");
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { draftReply } from "@/lib/ai";
import { postReply, ruleInputFor, syncLocation, type SyncStats } from "@/lib/sync";
import { validateReply } from "@/lib/reply-rules";
import { canEdit, clientScope, requireEditor, requireUser } from "@/lib/session";
import { isWidgetType, type Widget } from "@/lib/widgets";
import { slugify } from "@/lib/utils";
import { signIn, signOut } from "@/auth";
import { AuthError } from "next-auth";

// ---------- auth ----------
export async function demoSignInAction(formData: FormData) {
  await signIn("demo", { as: String(formData.get("as") ?? "owner"), redirectTo: "/" });
}
export async function googleSignInAction() {
  await signIn("google", { redirectTo: "/" });
}
/** Email / password login. Clients land on their own dashboard (see app/page.tsx). */
export async function passwordSignInAction(formData: FormData) {
  try {
    await signIn("password", {
      email: String(formData.get("email") ?? ""),
      password: String(formData.get("password") ?? ""),
      redirectTo: "/",
    });
  } catch (err) {
    if (err instanceof AuthError) redirect("/login?error=CredentialsSignin");
    throw err; // NEXT_REDIRECT on success
  }
}
export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

// ---------- helpers ----------
async function reviewForEditor(reviewId: string) {
  const user = await requireEditor();
  const review = await db.review.findFirst({
    where: { id: reviewId, location: { client: clientScope(user) } },
    include: { location: { include: { rule: true, client: true } } },
  });
  if (!review) throw new Error("Review not found");
  return { user, review };
}

// ---------- reviews ----------
export async function generateDraftAction(reviewId: string) {
  const { review } = await reviewForEditor(reviewId);
  const draft = await draftReply(review, ruleInputFor(review.location));
  await db.review.update({ where: { id: reviewId }, data: { draftReply: draft.text, draftSource: draft.source } });
  return draft;
}

export async function checkReplyAction(reviewId: string, text: string) {
  const { review } = await reviewForEditor(reviewId);
  return validateReply(text, review, ruleInputFor(review.location));
}

export async function saveDraftAction(reviewId: string, text: string) {
  await reviewForEditor(reviewId);
  await db.review.update({ where: { id: reviewId }, data: { draftReply: text, replyStatus: "PENDING_APPROVAL" } });
  revalidatePath("/inbox");
}

export async function postReplyAction(reviewId: string, text: string) {
  const { user } = await reviewForEditor(reviewId);
  const trimmed = text.trim();
  if (trimmed.length < 10) return { ok: false, error: "Reply is too short." };
  const res = await postReply(reviewId, trimmed, user.name ?? user.email);
  revalidatePath("/inbox");
  revalidatePath("/overview");
  return res;
}

export async function setFlagAction(reviewId: string, status: "SUSPECTED" | "REPORTED" | "DISMISSED" | "NONE") {
  await reviewForEditor(reviewId);
  await db.review.update({ where: { id: reviewId }, data: { flagStatus: status } });
  revalidatePath("/flags");
  revalidatePath("/inbox");
}

// ---------- sync ----------
export async function syncLocationAction(locationId: string): Promise<SyncStats> {
  const user = await requireEditor();
  const loc = await db.location.findFirst({ where: { id: locationId, client: clientScope(user) } });
  if (!loc) throw new Error("Location not found");
  const res = await syncLocation(locationId);
  revalidatePath("/", "layout");
  return res;
}

export async function syncClientAction(clientId: string) {
  const user = await requireEditor();
  const locs = await db.location.findMany({ where: { clientId, client: clientScope(user) } });
  const out: SyncStats[] = [];
  for (const l of locs) out.push(await syncLocation(l.id));
  revalidatePath("/", "layout");
  return out;
}

// ---------- clients ----------
export async function createClientAction(formData: FormData) {
  const user = await requireEditor();
  const name = z.string().min(2).max(80).parse(String(formData.get("name") ?? "").trim());
  const slug = slugify(name) || randomUUID().slice(0, 8);
  const client = await db.client.create({
    data: {
      agencyId: user.agencyId,
      name,
      slug: (await db.client.findFirst({ where: { agencyId: user.agencyId, slug } })) ? `${slug}-${Date.now().toString(36)}` : slug,
      industry: String(formData.get("industry") ?? "") || null,
      city: String(formData.get("city") ?? "") || null,
      color: String(formData.get("color") ?? "#7c3aed"),
    },
  });
  await db.activity.create({ data: { agencyId: user.agencyId, clientId: client.id, type: "CLIENT_CREATED", message: `Client ${name} created` } });
  redirect(`/clients/${client.id}`);
}

export async function deleteClientAction(clientId: string) {
  const user = await requireEditor();
  if (user.role !== "OWNER") throw new Error("Only owners can delete clients");
  await db.client.deleteMany({ where: { id: clientId, agencyId: user.agencyId } });
  redirect("/clients");
}

export async function toggleShareAction(clientId: string) {
  const user = await requireEditor();
  const c = await db.client.findFirstOrThrow({ where: { id: clientId, agencyId: user.agencyId } });
  await db.client.update({ where: { id: c.id }, data: { shareEnabled: !c.shareEnabled } });
  revalidatePath(`/clients/${clientId}`);
}

export async function rotateShareTokenAction(clientId: string) {
  const user = await requireEditor();
  await db.client.updateMany({ where: { id: clientId, agencyId: user.agencyId }, data: { shareToken: randomUUID().replace(/-/g, "") } });
  revalidatePath(`/clients/${clientId}`);
}

/** Adds a demo location to a client so the flow can be tried without Google. */
export async function addDemoLocationAction(clientId: string) {
  const user = await requireEditor();
  const client = await db.client.findFirstOrThrow({ where: { id: clientId, agencyId: user.agencyId } });
  const loc = await db.location.create({
    data: {
      clientId,
      googleAccountName: "accounts/demo-tronx",
      googleLocationName: `locations/demo-${client.slug}-${Date.now().toString(36)}`,
      title: `${client.name} (demo location)`,
      address: client.city ?? "Hyderabad",
      isDemo: true,
    },
  });
  await db.automationRule.create({ data: { locationId: loc.id, signOff: `Team ${client.name}` } });
  await syncLocation(loc.id);
  revalidatePath(`/clients/${clientId}`);
}

// ---------- automation rules ----------
export async function updateRuleAction(formData: FormData) {
  const user = await requireEditor();
  const locationId = String(formData.get("locationId"));
  const loc = await db.location.findFirstOrThrow({ where: { id: locationId, client: clientScope(user) }, include: { client: true } });
  const ratings = [1, 2, 3, 4, 5].filter((n) => formData.get(`auto_${n}`) === "on").join(",");
  const data = {
    autoReply: formData.get("autoReply") === "on",
    autoPostRatings: ratings,
    replyRatings: [1, 2, 3, 4, 5].filter((n) => formData.get(`reply_${n}`) === "on").join(",") || "1,2,3,4,5",
    maxAgeDays: Math.max(0, Math.min(3650, Number(formData.get("maxAgeDays") ?? 30) || 0)),
    tone: z.enum(["friendly", "formal", "warm-elegant", "casual"]).parse(formData.get("tone")),
    signOff: z.string().min(2).max(80).parse(String(formData.get("signOff") ?? "").trim()),
    customInstructions: String(formData.get("customInstructions") ?? "").trim() || null,
    skipSuspectedFake: formData.get("skipSuspectedFake") === "on",
  };
  await db.automationRule.upsert({ where: { locationId }, create: { locationId, ...data }, update: data });
  await db.activity.create({ data: { agencyId: user.agencyId, clientId: loc.clientId, type: "RULE_UPDATED", message: `Automation updated for ${loc.title}` } });
  revalidatePath("/automation");
}

// ---------- dashboards ----------
const widgetSchema = z.object({
  id: z.string().min(1).max(80),
  type: z.string().refine(isWidgetType),
  title: z.string().max(80).optional(),
  metric: z.enum(["avgRating", "total", "responseRate", "avgResponseHours", "unreplied", "pendingApproval", "suspected", "positivePct"]).optional(),
});
const dashboardSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(200).optional().nullable(),
  clientIds: z.array(z.string()).max(200),
  locationIds: z.array(z.string()).max(500),
  rangeDays: z.number().int().min(0).max(3650),
  widgets: z.array(widgetSchema).max(40),
});

async function ownDashboard(id: string) {
  const user = await requireUser();
  if (user.viewingAs) throw new Error("Read-only while viewing as a client.");
  const d = await db.dashboard.findFirst({ where: { id, userId: user.id } });
  if (!d) throw new Error("Dashboard not found");
  return { user, d };
}

export async function createDashboardAction(formData: FormData) {
  const user = await requireUser();
  if (user.viewingAs) throw new Error("Read-only while viewing as a client.");
  const name = String(formData.get("name") ?? "").trim() || "Untitled dashboard";
  const template = String(formData.get("template") ?? "default");
  const { defaultWidgets, newWidgetId } = await import("@/lib/widgets");
  const widgets: Widget[] =
    template === "blank"
      ? []
      : template === "reputation"
        ? [
            { id: newWidgetId(), type: "kpi", metric: "avgRating" },
            { id: newWidgetId(), type: "kpi", metric: "positivePct" },
            { id: newWidgetId(), type: "kpi", metric: "suspected" },
            { id: newWidgetId(), type: "sentiment_trend" },
            { id: newWidgetId(), type: "keyword_cloud" },
            { id: newWidgetId(), type: "distribution" },
          ]
        : defaultWidgets();
  const count = await db.dashboard.count({ where: { userId: user.id } });
  const d = await db.dashboard.create({ data: { userId: user.id, name, widgets: JSON.stringify(widgets), position: count } });
  redirect(`/dashboards/${d.id}?edit=1`);
}

export async function duplicateDashboardAction(id: string) {
  const { user, d } = await ownDashboard(id);
  const count = await db.dashboard.count({ where: { userId: user.id } });
  const copy = await db.dashboard.create({
    data: { userId: user.id, name: `${d.name} (copy)`, description: d.description, clientIds: d.clientIds, locationIds: d.locationIds, rangeDays: d.rangeDays, widgets: d.widgets, position: count },
  });
  redirect(`/dashboards/${copy.id}`);
}

export async function deleteDashboardAction(id: string) {
  await ownDashboard(id);
  await db.dashboard.delete({ where: { id } });
  redirect("/dashboards");
}

export async function saveDashboardAction(id: string, input: z.input<typeof dashboardSchema>) {
  const { user } = await ownDashboard(id);
  const data = dashboardSchema.parse(input);
  // Only keep client/location ids the user can actually see.
  const allowed = await db.client.findMany({ where: clientScope(user), select: { id: true, locations: { select: { id: true } } } });
  const clientIds = data.clientIds.filter((c) => allowed.some((a) => a.id === c));
  const locIds = new Set(allowed.flatMap((a) => a.locations.map((l) => l.id)));
  await db.dashboard.update({
    where: { id },
    data: {
      name: data.name,
      description: data.description ?? null,
      clientIds: JSON.stringify(clientIds),
      locationIds: JSON.stringify(data.locationIds.filter((l) => locIds.has(l))),
      rangeDays: data.rangeDays,
      widgets: JSON.stringify(data.widgets),
    },
  });
  revalidatePath(`/dashboards/${id}`);
  revalidatePath("/dashboards");
  return { ok: true };
}

// ---------- team ----------
export async function inviteUserAction(formData: FormData) {
  const user = await requireEditor();
  const email = z.email().parse(String(formData.get("email") ?? "").trim().toLowerCase());
  const role = z.enum(["OWNER", "MANAGER", "VIEWER", "CLIENT"]).parse(formData.get("role"));
  if (role === "OWNER" && user.role !== "OWNER") throw new Error("Only owners can add owners");
  const clientId = role === "CLIENT" ? z.string().min(1).parse(formData.get("clientId")) : null;
  if (clientId) await db.client.findFirstOrThrow({ where: { id: clientId, agencyId: user.agencyId } });
  await db.user.upsert({
    where: { email },
    create: { email, role, clientId, agencyId: user.agencyId },
    update: { role, clientId },
  });
  revalidatePath("/settings");
}

export async function removeUserAction(userId: string) {
  const user = await requireEditor();
  if (user.role !== "OWNER" || userId === user.id) throw new Error("Not allowed");
  await db.user.deleteMany({ where: { id: userId, agencyId: user.agencyId } });
  revalidatePath("/settings");
}

// ---------- competitors ----------
export async function addCompetitorAction(formData: FormData) {
  const user = await requireEditor();
  const clientId = String(formData.get("clientId"));
  await db.client.findFirstOrThrow({ where: { id: clientId, agencyId: user.agencyId } });
  const num = (k: string) => (formData.get(k) ? Number(formData.get(k)) : null);
  await db.competitor.create({
    data: {
      clientId,
      name: z.string().min(1).max(120).parse(String(formData.get("name") ?? "").trim()),
      mapsUrl: String(formData.get("mapsUrl") ?? "") || null,
      rating: num("rating"),
      reviewCount: num("reviewCount"),
      notes: String(formData.get("notes") ?? "") || null,
    },
  });
  revalidatePath("/competitors");
}

export async function deleteCompetitorAction(id: string) {
  const user = await requireEditor();
  await db.competitor.deleteMany({ where: { id, client: { agencyId: user.agencyId } } });
  revalidatePath("/competitors");
}

export async function isEditor() {
  const user = await requireUser();
  return canEdit(user);
}

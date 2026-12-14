import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const DB_FILE = `/tmp/tronx-orm-ops-${process.pid}.db`;
process.env.DATABASE_URL = `file:${DB_FILE}`;
process.env.TOKEN_ENCRYPTION_KEY = "c".repeat(64);
process.env.AUTH_GOOGLE_ID = "test-id";
process.env.AUTH_GOOGLE_SECRET = "test-secret";

type Db = typeof import("../src/lib/db").db;
let db: Db;
let ops: typeof import("../src/lib/portal-ops");
let pr: typeof import("../src/lib/portal-reviews");
let sync: typeof import("../src/lib/sync");

// Google is ALWAYS mocked here: nothing can reach the real API.
const calls: { method: string; url: string; body?: string }[] = [];
let googleFails: number | null = null;
beforeAll(async () => {
  execSync("npx prisma db push", { env: { ...process.env, DATABASE_URL: `file:${DB_FILE}` }, stdio: "ignore" });
  db = (await import("../src/lib/db")).db;
  ops = await import("../src/lib/portal-ops");
  pr = await import("../src/lib/portal-reviews");
  sync = await import("../src/lib/sync");
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url: String(url), body: init?.body ? String(init.body) : undefined });
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
    if (String(url).startsWith("https://oauth2.googleapis.com/token")) return googleFails === 401 ? json({ error: "invalid_grant" }, 400) : json({ access_token: "at", expires_in: 3600 });
    if (method === "PUT" && String(url).endsWith("/reply")) {
      if (googleFails) return json({ error: { message: "boom", status: "INTERNAL" } }, googleFails);
      return json({ comment: JSON.parse(String(init?.body)).comment, updateTime: new Date().toISOString() });
    }
    return json({ error: { message: "unexpected " + url } }, 404);
  });
});
afterAll(async () => {
  await db?.$disconnect();
  rmSync(DB_FILE, { force: true });
});
beforeEach(() => {
  calls.length = 0;
  googleFails = null;
});

let n = 0;
async function seed() {
  n++;
  const { encrypt } = await import("../src/lib/crypto");
  const agency = await db.agency.create({ data: { name: "T", slug: `t${n}-${Math.random()}` } });
  const conn = await db.googleConnection.create({ data: { agencyId: agency.id, googleEmail: `g${n}${Math.random()}@x.com`, encryptedRefreshToken: encrypt("rt"), scope: "business.manage" } });
  const mk = async (name: string) => {
    const c = await db.client.create({ data: { agencyId: agency.id, name, slug: `${name.toLowerCase()}-${n}-${Math.random()}` } });
    const l = await db.location.create({ data: { clientId: c.id, connectionId: conn.id, googleAccountName: "accounts/1", googleLocationName: `locations/${c.slug}`, title: `${name} HQ`, mapsUri: "https://maps.google.com/?cid=1" } });
    await db.automationRule.create({ data: { locationId: l.id, signOff: `Team ${name}` } });
    const mkReview = (i: number, rating: number, replied: boolean) =>
      db.review.create({
        data: { locationId: l.id, googleReviewName: `accounts/1/locations/${c.slug}/reviews/r${i}`, reviewerName: `Guest ${i}`, rating, comment: `comment ${i}`, createTime: new Date(Date.now() - i * 3600_000), updateTime: new Date(), ...(replied ? { replyText: "Thanks!", replyTime: new Date(), replyStatus: "POSTED" } : {}) },
      });
    const r5 = await mkReview(1, 5, true);
    const r1 = await mkReview(2, 1, false);
    const r2 = await mkReview(3, 2, true);
    const user = { id: `u-${c.id}`, email: `${c.slug}@tronx-orm`, role: "CLIENT", clientId: c.id, agencyId: agency.id, viewingAs: false };
    return { c, l, r5, r1, r2, user };
  };
  return { agency, conn, a: await mk("Oktober"), b: await mk("Cmr") };
}

describe("edit sent reply / publish", () => {
  it("edits a live reply via the mocked GBP PUT, records history and edit time", async () => {
    const { a } = await seed();
    const res = await ops.publishReply(a.user, a.r5.id, "  Thank you so much, Guest!\n\nTeam Oktober ");
    expect(res).toMatchObject({ ok: true, published: true });
    const puts = calls.filter((c) => c.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].url).toBe(`https://mybusiness.googleapis.com/v4/${a.r5.googleReviewName}/reply`);
    expect(JSON.parse(puts[0].body!).comment).toBe("Thank you so much, Guest!\n\nTeam Oktober");
    const r = await db.review.findUniqueOrThrow({ where: { id: a.r5.id }, include: { revisions: true } });
    expect(r.replyText).toBe("Thank you so much, Guest!\n\nTeam Oktober");
    expect(r.replyEditedAt).not.toBeNull();
    expect(r.replyUpdatedBy).toBe(a.user.email);
    expect(r.revisions.map((x) => x.action)).toEqual(["EDITED"]);
    // unchanged text → no Google call
    calls.length = 0;
    expect((await ops.publishReply(a.user, a.r5.id, r.replyText)).published).toBe(false);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(0);
  });

  it("enforces auth, tenant isolation and validation before touching Google", async () => {
    const { a, b } = await seed();
    const status = async (p: Promise<unknown>) => p.then(() => 200).catch((e) => (e as { status?: number }).status ?? 500);
    expect(await status(ops.publishReply(a.user, b.r5.id, "hello there"))).toBe(404);
    expect(await status(ops.publishReply(null, a.r5.id, "hello there"))).toBe(401);
    expect(await status(ops.publishReply({ ...a.user, role: "OWNER", clientId: null }, a.r5.id, "hello there"))).toBe(403);
    expect(await status(ops.publishReply({ ...a.user, viewingAs: true }, a.r5.id, "hello there"))).toBe(403);
    expect(await status(ops.publishReply(a.user, a.r5.id, " "))).toBe(400);
    expect(await status(ops.publishReply(a.user, a.r5.id, "x".repeat(4001)))).toBe(400);
    expect(await status(ops.publishReply(a.user, a.r5.id, 42))).toBe(400);
    expect(await status(ops.saveDraft(a.user, b.r1.id, "hello there"))).toBe(404);
    expect(await status(ops.flagReview(a.user, b.r1.id, "flag", { reason: "SPAM_FAKE" }))).toBe(404);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(0);
    expect((await db.review.findUniqueOrThrow({ where: { id: b.r5.id } })).replyText).toBe("Thanks!");
  });

  it("on Google failure keeps the live reply, saves the edit as a draft with an actionable message", async () => {
    const { a } = await seed();
    googleFails = 401;
    const res = await ops.publishReply(a.user, a.r5.id, "Edited reply text");
    expect(res).toMatchObject({ ok: false, savedDraft: true });
    expect(res.message).toMatch(/renewed by TronX.*saved as a draft/);
    const r = await db.review.findUniqueOrThrow({ where: { id: a.r5.id } });
    expect(r).toMatchObject({ replyStatus: "POSTED", replyText: "Thanks!", draftReply: "Edited reply text" });
    googleFails = 500;
    const r2 = await ops.publishReply(a.user, a.r1.id, "Sorry about your visit");
    expect(r2.ok).toBe(false);
    expect((await db.review.findUniqueOrThrow({ where: { id: a.r1.id } })).replyStatus).toBe("FAILED");
    // not connected → no Google call at all, draft kept
    await db.location.update({ where: { id: a.l.id }, data: { connectionId: null } });
    calls.length = 0;
    const r3 = await ops.publishReply(a.user, a.r1.id, "Another try");
    expect(r3.message).toMatch(/isn't connected/);
    expect(calls).toHaveLength(0);
  });

  it("saves and rejects drafts without posting", async () => {
    const { a } = await seed();
    await ops.saveDraft(a.user, a.r1.id, "We are sorry, please share your bill number.");
    let r = await db.review.findUniqueOrThrow({ where: { id: a.r1.id } });
    expect(r).toMatchObject({ replyStatus: "PENDING_APPROVAL", draftSource: "client" });
    await ops.rejectDraft(a.user, a.r1.id);
    r = await db.review.findUniqueOrThrow({ where: { id: a.r1.id } });
    expect(r).toMatchObject({ replyStatus: "NONE", draftReply: null });
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(0);
  });
});

describe("automation settings", () => {
  it("defaults OFF and never allows 1–2★ auto-publishing", async () => {
    const { a } = await seed();
    const rule = await db.automationRule.findUniqueOrThrow({ where: { locationId: a.l.id } });
    expect(rule.autoReply).toBe(false);
    expect(rule.mode).toBe("draft");
    const p = ops.parseSettings({ autoReply: true, mode: "auto", high: "auto", mid: "auto", negative: "draft_flag", tone: "warm", signOff: "Team Oktober", customInstructions: "", doNotMention: "discounts" });
    expect(p.db.autoPostRatings).toBe("3,4,5");
    expect(p.db.replyRatings).toBe("1,2,3,4,5");
    expect(() => ops.parseSettings({ ...p.data, negative: "auto" })).toThrow(/1–2★/);
    expect(() => ops.parseSettings({ ...p.data, tone: "angry" })).toThrow(/tone/);
    expect(() => ops.parseSettings({ ...p.data, signOff: "" })).toThrow(/Sign-off/);
    expect(() => ops.parseSettings({ ...p.data, autoReply: "yes" })).toThrow();
    expect(ops.settingsFromRule({ ...rule, ...p.db }, "Oktober")).toMatchObject({ high: "auto", mid: "auto", negative: "draft_flag", tone: "warm" });
  });

  it("is isolated per client and respects the agency pause", async () => {
    const { a, b } = await seed();
    const s = { autoReply: true, mode: "draft", high: "auto", mid: "draft", negative: "draft_flag", tone: "friendly", signOff: "Team Oktober", customInstructions: "", doNotMention: "" };
    await expect(ops.saveAutomation(a.user, b.l.id, s)).rejects.toMatchObject({ status: 404 });
    const res = await ops.saveAutomation(a.user, "all", s);
    expect(res.updated).toBe(1);
    expect((await db.automationRule.findUniqueOrThrow({ where: { locationId: a.l.id } })).autoReply).toBe(true);
    expect((await db.automationRule.findUniqueOrThrow({ where: { locationId: b.l.id } })).autoReply).toBe(false);
    await expect(ops.saveAutomation({ ...a.user, role: "MANAGER" }, "all", s)).rejects.toMatchObject({ status: 403 });
    await db.client.update({ where: { id: b.c.id }, data: { automationPaused: true } });
    await expect(ops.saveAutomation(b.user, "all", s)).rejects.toMatchObject({ status: 409 });
    expect((await ops.saveAutomation(b.user, "all", { ...s, autoReply: false })).ok).toBe(true);
  });

  it("automation drafts 1–2★ (never posts them) and posts nothing in draft mode or when paused", async () => {
    const { a } = await seed();
    await db.automationRule.update({ where: { locationId: a.l.id }, data: { autoReply: true, mode: "auto", autoPostRatings: "1,2,3,4,5", replyRatings: "1,2,3,4,5", maxAgeDays: 0, enabledAt: new Date(Date.now() - 365 * 86_400_000) } });
    await db.client.update({ where: { id: a.c.id }, data: { automationPaused: true } });
    expect(await sync.processRules(a.l.id)).toEqual({ autoPosted: 0, queued: 0 });
    await db.client.update({ where: { id: a.c.id }, data: { automationPaused: false } });
    const res = await sync.processRules(a.l.id);
    expect(res.autoPosted).toBe(0); // only unreplied review is 1★
    expect(res.queued).toBe(1);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(0);
    expect((await db.review.findUniqueOrThrow({ where: { id: a.r1.id } })).replyStatus).toBe("PENDING_APPROVAL");
  });
});

describe("negative reviews & flagging", () => {
  it("negative view surfaces 1–2★ plus flagged reviews, with filters", async () => {
    const { a, b } = await seed();
    const ids = async (status?: string) => (await db.review.findMany({ where: pr.reviewWhere(a.c.id, [a.l.id], { view: "negative", status }), select: { id: true } })).map((r) => r.id).sort();
    expect(await ids()).toEqual([a.r1.id, a.r2.id].sort());
    expect(await ids("unreplied")).toEqual([a.r1.id]);
    expect(await ids("replied")).toEqual([a.r2.id]);
    await ops.flagReview(a.user, a.r5.id, "flag", { reason: "CONFLICT", notes: "competitor" });
    expect(await ids()).toEqual([a.r1.id, a.r2.id, a.r5.id].sort());
    expect(await ids("flagged")).toEqual([a.r5.id]);
    // never leaks another client's reviews, even with a foreign location id
    const foreign = await db.review.findMany({ where: pr.reviewWhere(a.c.id, [a.l.id], { view: "negative", loc: b.l.id }) });
    expect(foreign.every((r) => r.locationId === a.l.id)).toBe(true);
    expect(await pr.negativeCounts(a.c.id)).toEqual({ unreplied: 1, flagged: 1, total: 2, recommended: 0 });
    await ops.flagReview(a.user, a.r1.id, "resolve");
    expect(await ids("resolved")).toEqual([a.r1.id]);
    expect((await pr.negativeCounts(a.c.id)).unreplied).toBe(0);
  });

  it("tracks flag → reported → resolved with timestamps and feeds the admin queue", async () => {
    const { a, agency } = await seed();
    await expect(ops.flagReview(a.user, a.r1.id, "flag", {})).rejects.toMatchObject({ status: 400 });
    await expect(ops.flagReview(a.user, a.r1.id, "reported")).rejects.toMatchObject({ status: 400 });
    await ops.flagReview(a.user, a.r1.id, "flag", { reason: "NEVER_VISITED", notes: "no bill" });
    let r = await db.review.findUniqueOrThrow({ where: { id: a.r1.id } });
    expect(r).toMatchObject({ flagState: "FLAGGED", flagReason: "NEVER_VISITED", flagNotes: "no bill", flaggedBy: a.user.email });
    // admin queue = open flags across the agency
    const queue = await db.review.findMany({ where: { flagState: { in: ["FLAGGED", "REPORTED"] }, location: { client: { agencyId: agency.id } } } });
    expect(queue.map((q) => q.id)).toEqual([a.r1.id]);
    await ops.flagReview(a.user, a.r1.id, "reported");
    r = await db.review.findUniqueOrThrow({ where: { id: a.r1.id } });
    expect(r.flagState).toBe("REPORTED");
    expect(r.reportedAt).not.toBeNull();
    // agency closes it from /admin (same applyFlag path)
    await ops.applyFlag({ email: "TronX (owner)", agencyId: agency.id }, { ...r, location: { clientId: a.c.id, title: a.l.title } }, "resolve");
    r = await db.review.findUniqueOrThrow({ where: { id: a.r1.id } });
    expect(r.flagState).toBe("RESOLVED");
    expect(r.flagClosedAt).not.toBeNull();
    const acts = await db.activity.findMany({ where: { clientId: a.c.id, type: { startsWith: "FLAG_" } } });
    expect(acts.map((x) => x.type)).toEqual(expect.arrayContaining(["FLAG_FLAGGED", "FLAG_REPORTED", "FLAG_RESOLVED"]));
    expect(ops.googleReviewLinks({ googleReviewName: r.googleReviewName, location: { mapsUri: null, placeId: "P1" } }).maps).toContain("place_id:P1");
    await ops.flagReview(a.user, a.r1.id, "clear");
    expect((await db.review.findUniqueOrThrow({ where: { id: a.r1.id } })).flagState).toBe("NONE");
  });
});

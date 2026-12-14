import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const DB_FILE = `/tmp/tronx-orm-ap-${process.pid}.db`;
process.env.DATABASE_URL = `file:${DB_FILE}`;
process.env.TOKEN_ENCRYPTION_KEY = "d".repeat(64);
delete process.env.AI_GATEWAY_API_KEY;
delete process.env.OPENAI_API_KEY;

// --- fake Google Business Profile -------------------------------------------------------
type Fresh = { rating: number; comment?: string; reply?: { comment: string; updateTime: Date }; createTime: Date; updateTime: Date; reviewerName: string };
const google = { reviews: new Map<string, Fresh>(), posted: [] as { name: string; text: string }[], failPost: false, getCalls: 0 };
vi.mock("../src/lib/gbp", () => ({
  gbpClientFor: () => ({
    getReview: async (name: string) => {
      google.getCalls++;
      const r = google.reviews.get(name);
      return r ? { name, isAnonymous: false, ...r } : null;
    },
    updateReply: async (name: string, comment: string) => {
      if (google.failPost) throw new Error("Google API 500: boom");
      google.posted.push({ name, text: comment });
      const r = google.reviews.get(name)!;
      r.reply = { comment, updateTime: new Date() };
      return { comment, updateTime: new Date() };
    },
    listReviews: async () => [],
  }),
}));
const sleeps: number[] = [];
vi.mock("../src/lib/auto-publish", async (orig) => ({ ...(await orig<typeof import("../src/lib/auto-publish")>()), sleep: async (ms: number) => void sleeps.push(ms) }));

type Db = typeof import("../src/lib/db").db;
let db: Db;
let sync: typeof import("../src/lib/sync");
let ap: typeof import("../src/lib/auto-publish");

beforeAll(async () => {
  execSync("npx prisma db push", { env: { ...process.env, DATABASE_URL: `file:${DB_FILE}` }, stdio: "ignore" });
  db = (await import("../src/lib/db")).db;
  sync = await import("../src/lib/sync");
  ap = await import("../src/lib/auto-publish");
});
afterAll(async () => {
  await db?.$disconnect();
  rmSync(DB_FILE, { force: true });
});
beforeEach(() => {
  google.reviews.clear();
  google.posted.length = 0;
  google.failPost = false;
  google.getCalls = 0;
  sleeps.length = 0;
});

let n = 0;
const CUTOFF = new Date(Date.now() - 3 * 3600_000);
async function seed(opts: { name?: string; signOff?: string; tone?: string; enabledAt?: Date | null; autoReply?: boolean; paused?: boolean; replyRatings?: string } = {}) {
  n++;
  const name = opts.name ?? `Cafe ${n}`;
  const agency = await db.agency.create({ data: { name: "A", slug: `ag${n}` } });
  const client = await db.client.create({ data: { agencyId: agency.id, name, slug: `c${n}`, category: "Cafe", automationPaused: !!opts.paused } });
  const conn = await db.googleConnection.create({ data: { agencyId: agency.id, googleEmail: `g${n}@x.com`, encryptedRefreshToken: "x", scope: "s" } });
  const loc = await db.location.create({ data: { clientId: client.id, connectionId: conn.id, googleAccountName: "accounts/1", googleLocationName: `locations/${n}`, title: `${name} Main` } });
  await db.automationRule.create({
    data: {
      locationId: loc.id, autoReply: opts.autoReply ?? true, mode: "auto", autoPostRatings: "3,4,5", replyRatings: opts.replyRatings ?? "1,2,3,4,5", negativeHandling: "draft_flag",
      tone: opts.tone ?? "friendly", signOff: opts.signOff ?? `Team ${name}`, enabledAt: opts.enabledAt === undefined ? CUTOFF : opts.enabledAt, maxAgeDays: 30,
    },
  });
  return { agency, client, loc, name };
}
let rn = 0;
async function review(locId: string, o: { rating: number; comment?: string | null; reviewer?: string; created?: Date; replied?: boolean }) {
  rn++;
  const name = `accounts/1/locations/x/reviews/r${rn}-${Math.random().toString(36).slice(2, 7)}`;
  const created = o.created ?? new Date(Date.now() - 600_000);
  const reply = o.replied ? { comment: "Thanks from the owner already", updateTime: new Date() } : undefined;
  google.reviews.set(name, { rating: o.rating, comment: o.comment ?? undefined, reply, createTime: created, updateTime: created, reviewerName: o.reviewer ?? "Anita Rao" });
  return db.review.create({ data: { locationId: locId, googleReviewName: name, reviewerName: o.reviewer ?? "Anita Rao", rating: o.rating, comment: o.comment ?? null, createTime: created, updateTime: created } });
}
const get = (id: string) => db.review.findUniqueOrThrow({ where: { id } });

describe("auto-publish safeguards", () => {
  it("never replies to the historical backlog (created before the enabledAt cutoff)", async () => {
    const s = await seed();
    const old = await review(s.loc.id, { rating: 5, comment: "Lovely coffee", created: new Date(CUTOFF.getTime() - 86_400_000) });
    const justBefore = await review(s.loc.id, { rating: 4, comment: "Nice ambience", created: new Date(CUTOFF.getTime() - 1000) });
    const res = await sync.processRules(s.loc.id);
    expect(res).toEqual({ autoPosted: 0, queued: 0 });
    expect(google.posted).toHaveLength(0);
    expect((await get(old.id)).replyStatus).toBe("NONE");
    expect((await get(justBefore.id)).replyStatus).toBe("NONE");
  });

  it("auto-publishes a NEW 3–5★ review, verifies it landed, and logs it", async () => {
    const s = await seed({ name: "Brew Times", signOff: "Team Brew Times" });
    const r = await review(s.loc.id, { rating: 5, comment: "The cold coffee was amazing and the staff were lovely", reviewer: "Anita Rao" });
    const res = await sync.processRules(s.loc.id);
    expect(res.autoPosted).toBe(1);
    expect(google.posted).toHaveLength(1);
    expect(google.posted[0].name).toBe((await get(r.id)).googleReviewName); // landed on the right review
    expect(google.posted[0].text).toContain("Anita");
    expect(google.posted[0].text.trim().endsWith("Team Brew Times")).toBe(true);
    expect((await get(r.id)).replyStatus).toBe("POSTED");
    const act = await db.activity.findMany({ where: { clientId: s.client.id, type: "REPLY_POSTED" } });
    expect(act).toHaveLength(1);
    expect(act[0].message).toMatch(/Auto-replied to Anita Rao \(5★\).*verified on Google/);
  });

  it("re-checks Google right before posting and never replies over an existing owner reply", async () => {
    const s = await seed();
    const r = await review(s.loc.id, { rating: 5, comment: "Great food", replied: true }); // Google already has a reply, our DB does not know
    const res = await sync.processRules(s.loc.id);
    expect(res.autoPosted).toBe(0);
    expect(google.posted).toHaveLength(0);
    const row = await get(r.id);
    expect(row.replyStatus).toBe("POSTED");
    expect(row.replyText).toBe("Thanks from the owner already");
    expect(await db.activity.count({ where: { clientId: s.client.id, type: "REPLY_AUTO_SKIPPED" } })).toBe(1);
  });

  it("1–2★ are only ever drafted, never published (rule and server guard)", async () => {
    const s = await seed();
    const one = await review(s.loc.id, { rating: 1, comment: "Food was cold and service slow" });
    const two = await review(s.loc.id, { rating: 2, comment: null });
    // even a hostile rule that lists 1,2 in autoPostRatings must not post
    await db.automationRule.update({ where: { locationId: s.loc.id }, data: { autoPostRatings: "1,2,3,4,5" } });
    const res = await sync.processRules(s.loc.id);
    expect(res.autoPosted).toBe(0);
    expect(res.queued).toBe(2);
    expect(google.posted).toHaveLength(0);
    expect((await get(one.id)).replyStatus).toBe("PENDING_APPROVAL");
    expect((await get(two.id)).draftReply).toMatch(/date/i);
    // direct server-side call is refused too
    const out = await sync.postReply(one.id, "Hi Anita, we are sorry to hear this and would like to understand more. Please share details.\n\nTeam", "automation");
    expect(out.ok).toBe(false);
    expect(google.posted).toHaveLength(0);
  });

  it("Oktober-style rule (replyRatings 3,4,5): 1–2★ get nothing at all", async () => {
    const s = await seed({ name: "Oktober", replyRatings: "3,4,5" });
    const one = await review(s.loc.id, { rating: 1, comment: "Bad evening" });
    const four = await review(s.loc.id, { rating: 4, comment: "Good beer and music" });
    const res = await sync.processRules(s.loc.id);
    expect(res.autoPosted).toBe(1);
    expect((await get(one.id)).replyStatus).toBe("NONE");
    expect((await get(four.id)).replyStatus).toBe("POSTED");
  });

  it("rating-only review: thanks and asks for date, time and bill number", async () => {
    const s = await seed();
    const r = await review(s.loc.id, { rating: 4, comment: null, reviewer: "Karthik G" });
    await sync.processRules(s.loc.id);
    const text = google.posted[0].text;
    expect(text).toContain("Karthik");
    expect(text).toMatch(/date, time and bill number/i);
    expect((await get(r.id)).replyStatus).toBe("POSTED");
  });

  it("formal Mirabilis sign-off stays two lines", async () => {
    const s = await seed({ name: "Mirabilis", tone: "formal", signOff: "Warm regards,\nTeam Mirabilis" });
    await review(s.loc.id, { rating: 5, comment: "Wonderful dinner, the lamb was perfect", reviewer: "Ravi Teja" });
    await sync.processRules(s.loc.id);
    expect(google.posted[0].text.endsWith("Warm regards,\nTeam Mirabilis")).toBe(true);
    expect(google.posted[0].text).toMatch(/^Dear Ravi,/);
  });

  it("no cutoff yet: switches the cutoff on and posts nothing this run", async () => {
    const s = await seed({ enabledAt: null });
    await review(s.loc.id, { rating: 5, comment: "Great" });
    const res = await sync.processRules(s.loc.id);
    expect(res).toEqual({ autoPosted: 0, queued: 0 });
    expect(google.posted).toHaveLength(0);
    expect((await db.automationRule.findUniqueOrThrow({ where: { locationId: s.loc.id } })).enabledAt).not.toBeNull();
  });

  it("auto-reply OFF or client paused (e.g. Anaganaga): nothing drafted, nothing posted", async () => {
    const off = await seed({ name: "Anaganaga", autoReply: false });
    const paused = await seed({ name: "Paused", paused: true });
    const a = await review(off.loc.id, { rating: 5, comment: "Great" });
    const b = await review(paused.loc.id, { rating: 5, comment: "Great" });
    expect(await sync.processRules(off.loc.id)).toEqual({ autoPosted: 0, queued: 0 });
    expect(await sync.processRules(paused.loc.id)).toEqual({ autoPosted: 0, queued: 0 });
    expect(google.posted).toHaveLength(0);
    expect((await get(a.id)).replyStatus).toBe("NONE");
    expect((await get(b.id)).replyStatus).toBe("NONE");
  });

  it("a failed post falls back to a held draft and is logged (not retried blindly)", async () => {
    const s = await seed();
    const r = await review(s.loc.id, { rating: 5, comment: "Loved the dosa" });
    google.failPost = true;
    const res = await sync.processRules(s.loc.id);
    expect(res.autoPosted).toBe(0);
    const row = await get(r.id);
    expect(row.replyStatus).toBe("PENDING_APPROVAL");
    expect(row.draftReply).toBeTruthy();
    expect(row.replyError).toMatch(/boom/);
    expect(await db.activity.count({ where: { clientId: s.client.id, type: "REPLY_AUTO_FAILED" } })).toBe(1);
    google.failPost = false;
    await sync.processRules(s.loc.id); // PENDING_APPROVAL is no longer picked up
    expect(google.posted).toHaveLength(0);
  });

  it("rate limits: pauses between posts and caps posts per location per run", async () => {
    const s = await seed();
    for (let i = 0; i < 13; i++) await review(s.loc.id, { rating: 5, comment: `Great dosa number ${i}`, reviewer: `Guest${String.fromCharCode(65 + i)} Kumar` });
    const res = await sync.processRules(s.loc.id);
    expect(res.autoPosted).toBe(ap.AUTO_POST_MAX_PER_LOCATION);
    expect(sleeps.length).toBe(ap.AUTO_POST_MAX_PER_LOCATION - 1);
    expect(sleeps.every((ms) => ms >= 1000)).toBe(true);
    // remainder is left untouched for the next run
    expect(await db.review.count({ where: { locationId: s.loc.id, replyStatus: "NONE" } })).toBe(3);
  });

  it("a review whose rating was edited down to 1–2★ on Google is drafted, not posted", async () => {
    const s = await seed();
    const r = await review(s.loc.id, { rating: 5, comment: "Great place" });
    const g = google.reviews.get((await get(r.id)).googleReviewName)!;
    g.rating = 1;
    g.comment = "Changed my mind, terrible";
    const res = await sync.processRules(s.loc.id);
    expect(res.autoPosted).toBe(0);
    expect(google.posted).toHaveLength(0);
    const row = await get(r.id);
    expect(row.rating).toBe(1);
    expect(row.replyStatus).toBe("PENDING_APPROVAL");
  });
});

describe("auto-publish helpers", () => {
  it("nextEnabledAt: OFF→ON sets now, stays while ON, clears when OFF", () => {
    const now = new Date("2026-12-14T10:30:00Z");
    expect(ap.nextEnabledAt(null, true, now)).toEqual(now);
    expect(ap.nextEnabledAt({ autoReply: false, enabledAt: null }, true, now)).toEqual(now);
    const earlier = new Date("2026-12-01T00:00:00Z");
    expect(ap.nextEnabledAt({ autoReply: true, enabledAt: earlier }, true, now)).toEqual(earlier);
    expect(ap.nextEnabledAt({ autoReply: true, enabledAt: earlier }, false, now)).toBeNull();
  });
  it("autoPublishCheck blocks numbers but allows the business name and sign-off", () => {
    const rule = { tone: "friendly", signOff: "Team 24 Roots", businessName: "24 Roots", category: "Cafe" } as never;
    const review = { reviewerName: "Sneha Reddy", rating: 5, comment: "Loved the vibe" };
    expect(ap.autoPublishCheck("Hi Sneha, thank you for loving the vibe at 24 Roots. We hope to see you again soon.\n\nTeam 24 Roots", review, rule).ok).toBe(true);
    const bad = ap.autoPublishCheck("Hi Sneha, thank you for the 10/10 rating. We hope to see you again soon.\n\nTeam 24 Roots", review, rule);
    expect(bad.ok).toBe(false);
    expect(bad.issues.join(" ")).toMatch(/number/i);
  });
});

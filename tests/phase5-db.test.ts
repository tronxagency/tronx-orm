import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const DB_FILE = `/tmp/tronx-orm-p5-${process.pid}.db`;
process.env.DATABASE_URL = `file:${DB_FILE}`;
process.env.TOKEN_ENCRYPTION_KEY = "d".repeat(64);
delete process.env.GOOGLE_PLACES_API_KEY;
delete process.env.AI_GATEWAY_API_KEY;
delete process.env.OPENAI_API_KEY;

type Db = typeof import("../src/lib/db").db;
let db: Db;
let le: typeof import("../src/lib/login-email");
let sync: typeof import("../src/lib/sync");
let ins: typeof import("../src/lib/insights");
let rk: typeof import("../src/lib/rankings");

const placesCalls: { url: string; mask: string; body: string }[] = [];
beforeAll(async () => {
  execSync("npx prisma db push", { env: { ...process.env, DATABASE_URL: `file:${DB_FILE}` }, stdio: "ignore" });
  db = (await import("../src/lib/db")).db;
  le = await import("../src/lib/login-email");
  sync = await import("../src/lib/sync");
  ins = await import("../src/lib/insights");
  rk = await import("../src/lib/rankings");
  // Only the Places API is mocked here; anything else fails loudly.
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    placesCalls.push({ url: String(url), mask: h["X-Goog-FieldMask"], body: String(init?.body ?? "") });
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "Content-Type": "application/json" } });
    if (String(url).includes("places.googleapis.com/v1/places:searchText")) {
      const places = [
        { id: "comp1", displayName: { text: "Rival Brew" }, rating: 4.4, userRatingCount: 900, location: { latitude: 17.43, longitude: 78.41 } },
        { id: "own-other", displayName: { text: "Our Other Outlet" }, rating: 4.1, userRatingCount: 100 },
        { id: "self-place", displayName: { text: "Self" }, rating: 4.6, userRatingCount: 5000 },
        { id: "comp2", displayName: { text: "Hops House" }, rating: 4.2, userRatingCount: 300 },
      ];
      return json({ places: h["X-Goog-FieldMask"] === "places.id" ? places.map((p) => ({ id: p.id })) : places });
    }
    if (String(url).includes("places.googleapis.com/v1/places/")) return json({ location: { latitude: 17.4326, longitude: 78.4071 } });
    return new Response("unexpected", { status: 500 });
  });
});
afterAll(async () => {
  await db?.$disconnect();
  rmSync(DB_FILE, { force: true });
});

let n = 0;
async function seedClient(name: string, agencyId?: string) {
  n++;
  const agency = agencyId ? { id: agencyId } : await db.agency.create({ data: { name: "A", slug: `a${n}-${Math.random()}` } });
  const c = await db.client.create({ data: { agencyId: agency.id, name, slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${n}`, category: "Brewery" } });
  const user = await db.user.create({ data: { email: `${c.slug}@tronx-orm`, role: "CLIENT", agencyId: agency.id, clientId: c.id, passwordHash: "$2b$10$abcdefghijklmnopqrstuv" } });
  const l = await db.location.create({ data: { clientId: c.id, googleAccountName: "accounts/1", googleLocationName: `locations/${c.slug}`, title: `${name} Jubilee Hills`, address: "Plot 265, Road No. 10, Jubilee Hills, Hyderabad, Telangana 500033", placeId: "self-place", primaryCategoryName: "Brewpub" } });
  await db.location.create({ data: { clientId: c.id, googleAccountName: "accounts/1", googleLocationName: `locations/${c.slug}-2`, title: `${name} Other`, placeId: "own-other" } });
  return { agencyId: agency.id, client: c, user, loc: l };
}

describe("email logins", () => {
  it("adds the client's email as a login alias, keeps the login ID and password", async () => {
    const a = await seedClient("Roots");
    await le.setClientLoginEmail(a.agencyId, a.client.id, "The24Roots@Gmail.com");
    const viaEmail = await le.findLoginUser("the24roots@gmail.com");
    const viaId = await le.findLoginUser(a.user.email);
    expect(viaEmail?.id).toBe(a.user.id);
    expect(viaId?.id).toBe(a.user.id);
    expect(viaEmail?.passwordHash).toBe(a.user.passwordHash);
    expect((await db.client.findUnique({ where: { id: a.client.id } }))?.contactEmail).toBe("the24roots@gmail.com");
    // clearing removes the alias
    await le.setClientLoginEmail(a.agencyId, a.client.id, "");
    expect(await le.findLoginUser("the24roots@gmail.com")).toBeNull();
  });
  it("rejects invalid, duplicate and cross-agency emails", async () => {
    const a = await seedClient("Alpha");
    const b = await seedClient("Beta");
    await expect(le.setClientLoginEmail(a.agencyId, a.client.id, "not-an-email")).rejects.toThrow(/valid/);
    await expect(le.setClientLoginEmail(a.agencyId, a.client.id, "x@tronx-orm")).rejects.toThrow(/valid/);
    await le.setClientLoginEmail(a.agencyId, a.client.id, "owner@alpha.com");
    await expect(le.setClientLoginEmail(b.agencyId, b.client.id, "owner@alpha.com")).rejects.toThrow(/already used/);
    await expect(le.setClientLoginEmail(b.agencyId, b.client.id, b.user.email.replace(b.client.slug, a.client.slug))).rejects.toThrow();
    await expect(le.setClientLoginEmail(a.agencyId, b.client.id, "new@beta.com")).rejects.toThrow(/not found/);
    expect(await le.findLoginUser("new@beta.com")).toBeNull();
  });
  it("invite text never contains a password", () => {
    const inv = le.portalInvite({ clientName: "24 Roots", slug: "24-roots", loginEmail: "the24roots@gmail.com", loginId: "24-roots@tronx-orm" });
    expect(inv.to).toBe("the24roots@gmail.com");
    expect(inv.body).toContain("/p/24-roots/login");
    expect(inv.body).toMatch(/share it with you separately/);
  });
});

describe("1★ automation", () => {
  it("auto-flags new 1★ reviews, policy-checks 1–2★, never flags old history", async () => {
    const a = await seedClient("Flaggy");
    const mk = (id: string, rating: number, comment: string | null, daysAgo: number) =>
      db.review.create({ data: { locationId: a.loc.id, googleReviewName: `g/${a.loc.id}/${id}`, reviewerName: "X", rating, comment, createTime: new Date(Date.now() - daysAgo * 86_400_000), updateTime: new Date() } });
    await mk("new1", 1, "Food was cold and the waiter was rude", 1);
    await mk("newspam", 1, "Never visited, my friend said it's bad", 2);
    await mk("old1", 1, "bad", 400);
    await mk("new2", 2, "bastard owner", 1);
    const flagged = await sync.autoHandleNegatives(a.loc.id, new Set([`g/${a.loc.id}/new1`, `g/${a.loc.id}/newspam`, `g/${a.loc.id}/old1`, `g/${a.loc.id}/new2`]));
    expect(flagged).toBe(2);
    const rows = Object.fromEntries((await db.review.findMany({ where: { locationId: a.loc.id } })).map((r) => [r.googleReviewName.split("/").pop(), r]));
    expect(rows.new1.flagState).toBe("FLAGGED");
    expect(rows.new1.flaggedBy).toBe("automation");
    expect(rows.new1.policyVerdict).toBe("GENUINE");
    expect(rows.newspam.policyVerdict).toBe("RECOMMEND_REPORT");
    expect(rows.newspam.flagReason).toBe("NEVER_VISITED");
    expect(rows.old1.flagState).toBe("NONE");
    expect(rows.old1.policyCheckedAt).not.toBeNull();
    expect(rows.new2.flagState).toBe("NONE");
    expect(rows.new2.policyCategory).toBe("PROFANITY");
  });
});

describe("insights + rankings", () => {
  it("insights only use the client's own reviews and rank real themes", async () => {
    const a = await seedClient("InsA");
    const b = await seedClient("InsB");
    const add = (locationId: string, i: number, rating: number, comment: string) =>
      db.review.create({ data: { locationId, googleReviewName: `i/${locationId}/${i}`, reviewerName: "G", rating, comment, createTime: new Date(Date.now() - (i % 20) * 86_400_000), updateTime: new Date() } });
    for (let i = 0; i < 6; i++) await add(a.loc.id, i, 1, "Waited an hour, very slow service");
    for (let i = 6; i < 9; i++) await add(a.loc.id, i, 2, "Staff was rude");
    for (let i = 9; i < 20; i++) await add(a.loc.id, i, 5, "Great beer");
    for (let i = 0; i < 30; i++) await add(b.loc.id, i, 1, "Dirty washrooms");
    const x = await ins.computeInsights(a.client.id, "Brewery");
    expect(x.totals.reviews).toBe(20);
    expect(x.totals.negative).toBe(9);
    expect(x.themes.slice(0, 2).map((t) => t.theme)).toContain("Wait time");
    expect(x.themes.find((t) => t.theme === "Wait time")?.count).toBe(6);
    expect(x.themes.some((t) => t.theme === "Cleanliness")).toBe(false);
    expect(x.top3[0].action.length).toBeGreaterThan(20);
    const foreign = await ins.computeInsights(a.client.id, "Brewery", b.loc.id);
    expect(foreign.location).toBeNull(); // a foreign location id is ignored, never read
    expect(foreign.totals.reviews).toBe(20);
  });

  it("weekly refresh records nothing fake when Places / AI are not configured", async () => {
    await seedClient("NoKey");
    const before = await db.rankCheck.count();
    const r = await rk.runWeeklyRefresh({ budgetMs: 20_000 });
    expect(r.places).toBe("not_configured");
    expect(r.ai).toBeNull();
    expect(await db.rankCheck.count()).toBe(before);
    expect(await db.competitorSnapshot.count()).toBe(0);
    expect((await db.jobRun.findFirst({ orderBy: { startedAt: "desc" } }))?.status).toBe("skipped");
  });

  it("with a Places key: free IDs-only rank calls, competitors exclude the client's own outlets", async () => {
    process.env.GOOGLE_PLACES_API_KEY = "test-key";
    try {
      const a = await seedClient("Ranky");
      placesCalls.length = 0;
      const r = await rk.runWeeklyRefresh({ budgetMs: 20_000, locationIds: [a.loc.id] });
      expect(r.errors).toEqual([]);
      const ranks = await db.rankCheck.findMany({ where: { locationId: a.loc.id } });
      expect(ranks.length).toBeGreaterThanOrEqual(3);
      expect(ranks.every((x) => x.rank === 3)).toBe(true);
      expect(ranks.map((x) => x.keyword)).toContain("brewpub in Jubilee Hills");
      const searchCalls = placesCalls.filter((c) => c.url.endsWith(":searchText"));
      expect(searchCalls.filter((c) => c.mask === "places.id").length).toBe(ranks.length);
      expect(searchCalls.filter((c) => c.mask !== "places.id").length).toBe(1);
      expect(JSON.parse(searchCalls[0].body).locationBias.circle.center.latitude).toBeCloseTo(17.4326);
      const snaps = await db.competitorSnapshot.findMany({ where: { locationId: a.loc.id } });
      expect(snaps.map((s) => s.placeId).sort()).toEqual(["comp1", "comp2", "self-place"]);
      expect(snaps.find((s) => s.isSelf)?.reviewCount).toBe(5000);
      const data = await rk.rankingData([a.loc.id]);
      expect(data.competitors[0].isSelf).toBe(true);
      // isolation: another client's location ids return nothing of this one
      const other = await seedClient("Other");
      expect((await rk.rankingData([other.loc.id])).hasData).toBe(false);
    } finally {
      delete process.env.GOOGLE_PLACES_API_KEY;
    }
  });

  it("weekly cron route requires CRON_SECRET", async () => {
    process.env.CRON_SECRET = "s3cret";
    const { GET } = await import("../src/app/api/cron/weekly/route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest("http://x/api/cron/weekly"));
    expect(res.status).toBe(401);
    const res2 = await GET(new NextRequest("http://x/api/cron/weekly", { headers: { authorization: "Bearer wrong" } }));
    expect(res2.status).toBe(401);
  });
});

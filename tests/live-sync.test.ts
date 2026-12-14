import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const DB_FILE = `/tmp/tronx-orm-test-${process.pid}.db`;
process.env.DATABASE_URL = `file:${DB_FILE}`;
process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
process.env.AUTH_GOOGLE_ID = "test-id";
process.env.AUTH_GOOGLE_SECRET = "test-secret";

type Db = typeof import("../src/lib/db").db;
let db: Db;
let sync: typeof import("../src/lib/sync");
let onboarding: typeof import("../src/lib/onboarding");
let exporter: typeof import("../src/lib/export-clients");
let encrypt: (s: string) => string;

const calls: { method: string; url: string }[] = [];
let ns = 0;
let reviewPages: Record<string, unknown>[][] = [];
const putReplies = new Map<string, { comment: string; updateTime: string }>();

function review(i: number, daysAgo: number, replied = false) {
  const t = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  return { name: `accounts/1/locations/9/reviews/t${ns}r${i}`, reviewer: { displayName: `Guest ${i}` }, starRating: "FIVE", comment: `Lovely food ${i}`, createTime: t, updateTime: t, ...(replied ? { reviewReply: { comment: "Thanks!", updateTime: t } } : {}) };
}

beforeAll(async () => {
  execSync("npx prisma db push", { env: { ...process.env, DATABASE_URL: `file:${DB_FILE}` }, stdio: "ignore" });
  db = (await import("../src/lib/db")).db;
  sync = await import("../src/lib/sync");
  onboarding = await import("../src/lib/onboarding");
  exporter = await import("../src/lib/export-clients");
  encrypt = (await import("../src/lib/crypto")).encrypt;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url: String(url) });
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
    if (String(url).startsWith("https://oauth2.googleapis.com/token")) return json({ access_token: "at", expires_in: 3600 });
    if (method === "PUT" && String(url).endsWith("/reply")) {
      const reply = { comment: JSON.parse(String(init?.body)).comment, updateTime: new Date().toISOString() };
      putReplies.set(String(url).replace("https://mybusiness.googleapis.com/v4/", "").replace(/\/reply$/, ""), reply);
      return json(reply);
    }
    if (method === "GET" && /\/reviews\/[^?/]+$/.test(String(url))) {
      const name = String(url).replace("https://mybusiness.googleapis.com/v4/", "");
      const found = reviewPages.flat().find((r) => r.name === name);
      return found ? json({ ...found, ...(putReplies.has(name) ? { reviewReply: putReplies.get(name) } : {}) }) : json({ error: { message: "not found" } }, 404);
    }
    if (String(url).includes("/reviews?")) {
      const token = new URL(String(url)).searchParams.get("pageToken");
      const idx = token ? Number(token) : 0;
      return json({ reviews: reviewPages[idx] ?? [], ...(idx + 1 < reviewPages.length ? { nextPageToken: String(idx + 1) } : {}) });
    }
    return json({ error: { message: "unexpected " + url } }, 404);
  });
});

afterAll(async () => {
  await db?.$disconnect();
  rmSync(DB_FILE, { force: true });
});

beforeEach(() => {
  ns++;
  calls.length = 0;
});

async function setup(autoReply: boolean) {
  const agency = await db.agency.create({ data: { name: "T", slug: `t-${Math.random()}` } });
  const conn = await db.googleConnection.create({ data: { agencyId: agency.id, googleEmail: `g${Math.random()}@x.com`, encryptedRefreshToken: encrypt("rt"), scope: "business.manage" } });
  const client = await db.client.create({ data: { agencyId: agency.id, name: "Native South", slug: `ns-${Math.random()}` } });
  const [locId] = await onboarding.attachLocations(client.id, client.name, [
    { name: `locations/9${Math.floor(Math.random() * 1e6)}`, title: "Native South · Jubilee Hills", address: "Road 36, Jubilee Hills, Hyderabad", accountName: "accounts/1", accountDisplayName: "TRONX", connectionId: conn.id, googleEmail: conn.googleEmail, placeId: "ChIJtest", primaryCategory: "categories/gcid:south_indian_restaurant", primaryCategoryName: "South Indian restaurant" },
  ], { ...onboarding.defaultReplySettings(client.name), autoReply });
  // The cutoff is "now" when switched on; these fixtures use reviews from the last days, so move it back.
  if (autoReply) await db.automationRule.update({ where: { locationId: locId }, data: { enabledAt: new Date(Date.now() - 7 * 86_400_000) } });
  return { agency, client, locId };
}

describe("live sync (mocked Google API)", () => {
  it("imports default to auto-reply OFF and sync never posts", async () => {
    reviewPages = [[review(1, 1), review(2, 2, true)], [review(3, 40)]];
    const { locId } = await setup(false);
    const rule = await db.automationRule.findUnique({ where: { locationId: locId } });
    expect(rule?.autoReply).toBe(false);
    expect(onboarding.defaultReplySettings("X").autoReply).toBe(false);

    const s = await sync.syncLocation(locId);
    expect(s.error).toBeUndefined();
    expect(s.fetched).toBe(3); // followed nextPageToken
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(0);
    const rows = await db.review.findMany({ where: { locationId: locId } });
    expect(rows).toHaveLength(3);
    expect(rows.filter((r) => r.replyStatus === "POSTED")).toHaveLength(1);
    expect(rows.filter((r) => r.replyStatus === "NONE")).toHaveLength(2);
    expect(rows.every((r) => !r.draftReply)).toBe(true);
    const loc = await db.location.findUniqueOrThrow({ where: { id: locId } });
    expect(loc.lastSyncedAt).not.toBeNull();
    expect(loc.reviewsSyncedThrough).not.toBeNull();
  });

  it("incremental sync stops paging once reviews are older than the last sync", async () => {
    reviewPages = [[review(1, 1), review(2, 2, true)], [review(3, 40)]];
    const { locId } = await setup(false);
    await sync.syncLocation(locId);
    calls.length = 0;
    reviewPages = [[review(4, 0), review(1, 5)], [review(3, 40)]];
    const s = await sync.syncLocation(locId);
    expect(calls.filter((c) => c.url.includes("/reviews?"))).toHaveLength(1);
    expect(s.created).toBe(1);
  });

  it("posts replies only when auto-reply is ON *and* mode is auto-publish", async () => {
    reviewPages = [[review(10, 1)]];
    const { locId } = await setup(true);
    // Auto-reply ON but default mode = drafts for approval → nothing posted.
    await sync.syncLocation(locId);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(0);
    expect((await db.review.findFirstOrThrow({ where: { locationId: locId } })).replyStatus).toBe("PENDING_APPROVAL");
    await db.automationRule.update({ where: { locationId: locId }, data: { mode: "auto" } });
    await db.review.updateMany({ where: { locationId: locId }, data: { replyStatus: "NONE", draftReply: null } });
    await sync.processRules(locId);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1);
  });

  it("export hides passwords unless created/reset in that export", async () => {
    reviewPages = [[]];
    const { agency, client } = await setup(false);
    const col = (h: string) => (exporter.EXPORT_HEADERS as readonly string[]).indexOf(h);
    let rows = await exporter.buildExportRows(agency.id);
    expect(rows).toHaveLength(1);
    expect(rows[0][col("Client")]).toBe("Native South");
    expect(rows[0][col("GBP Account ID")]).toBe("1"); // GBP account id
    expect(rows[0][col("Place ID")]).toBe("ChIJtest");
    expect(rows[0][col("Maps link")]).toContain("place_id:ChIJtest");
    expect(rows[0][col("Login email")]).toBe(""); // no login yet
    expect(rows[0][col("Auto-reply status")]).toBe("OFF");
    expect(rows[0].length).toBe(exporter.EXPORT_HEADERS.length);
    rows = await exporter.buildExportRows(agency.id, { createMissing: true });
    expect(rows[0][col("Login email")]).toMatch(/^ns-[\d.]+@tronx-orm$/);
    expect(rows[0][col("Password")].length).toBeGreaterThanOrEqual(14);
    const user = await db.user.findFirstOrThrow({ where: { clientId: client.id } });
    expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
    rows = await exporter.buildExportRows(agency.id);
    expect(rows[0][col("Password")]).toBe(exporter.PASSWORD_HIDDEN);
    rows = await exporter.buildExportRows(agency.id, { resetAll: true });
    expect(rows[0][col("Password")]).not.toBe(exporter.PASSWORD_HIDDEN);
    expect(rows[0][col("Portal URL")]).toMatch(/\/p\/ns-[\d.]+$/);
    expect(rows[0][col("Category")]).toBe("Restaurant");
    const buf = await exporter.buildClientsExport(agency.id);
    expect(buf.subarray(0, 2).toString()).toBe("PK"); // xlsx zip
  });

  it("generates unique login IDs", async () => {
    expect(onboarding.loginIdFor("Dravida | South By Cravery")).toBe("dravidasouthbycravery@tronx-orm");
    expect(onboarding.ratingsCsv([5, 3, 4, 4, 9])).toBe("3,4,5");
  });
});

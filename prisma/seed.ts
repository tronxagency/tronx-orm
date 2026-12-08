/**
 * Seeds DEMO data. Every client/location/review created here is marked
 * isDemo = true and shown with a "Demo data" badge in the UI. Client names are
 * TRONX clients; reviewers, texts and ratings are fictional samples.
 */
import "dotenv/config";
import { db } from "../src/lib/db";
import { templateReply } from "../src/lib/reply-rules";
import { analyzeSentiment } from "../src/lib/sentiment";
import { burstCounts, scoreFakeReview } from "../src/lib/fake-review";
import { DEMO_NAMES, demoComment } from "../src/lib/gbp/demo-content";
import { applyClientLoginSeed } from "../src/lib/client-logins-seed";
import { defaultWidgets, newWidgetId, type Widget } from "../src/lib/widgets";

let seed = 20261208;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];

const CLIENTS = [
  { name: "Native South", industry: "South Indian restaurant", color: "#16a34a", tone: "friendly", signOff: "Team Native South", locs: ["Jubilee Hills", "Gachibowli"], avg: 4.4 },
  { name: "Brew Times", industry: "Cafe", color: "#b45309", tone: "friendly", signOff: "Team Brew Times", locs: ["Kondapur"], avg: 4.3 },
  { name: "Amnesia Sky Bar", industry: "Rooftop bar", color: "#7c3aed", tone: "friendly", signOff: "Team Amnesia Sky Bar", locs: ["Hitech City"], avg: 4.1, maxAgeDays: 30 },
  { name: "Dravida | South By Cravery", industry: "South Indian restaurant", color: "#dc2626", tone: "friendly", signOff: "Team Dravida", locs: ["Madhapur"], avg: 4.2 },
  { name: "Mirabilis", industry: "Fine dining", color: "#0f766e", tone: "formal", signOff: "Warm regards, Team Mirabilis", locs: ["Banjara Hills"], avg: 4.6 },
  { name: "Scarlett Noir Kitchen & Bar", industry: "Kitchen & bar", color: "#be123c", tone: "friendly", signOff: "Team Scarlett Noir", locs: ["Jubilee Hills"], avg: 4.0 },
  { name: "24 Roots", industry: "Restaurant", color: "#65a30d", tone: "friendly", signOff: "Team 24 Roots", locs: ["Kokapet"], avg: 4.3 },
  { name: "Shobha Collective", industry: "Lakeside event venue", color: "#a16207", tone: "warm-elegant", signOff: "Team Shobha Collective", locs: ["Gandipet"], avg: 4.5 },
];

// 9th client: replies only to 3-5★ reviews (1-2★ are left for the team to handle personally).
const OKTOBER: SeedClient = { name: "Oktober - The Brewery", industry: "Brewery & kitchen", color: "#d97706", tone: "friendly", signOff: "Team Oktober", locs: ["Jubilee Hills"], avg: 4.2, replyRatings: "3,4,5" };

function ratingAround(avg: number) {
  const r = rand();
  if (avg >= 4.5) return r < 0.72 ? 5 : r < 0.9 ? 4 : r < 0.95 ? 3 : r < 0.97 ? 2 : 1;
  if (avg >= 4.2) return r < 0.6 ? 5 : r < 0.82 ? 4 : r < 0.9 ? 3 : r < 0.95 ? 2 : 1;
  return r < 0.52 ? 5 : r < 0.75 ? 4 : r < 0.86 ? 3 : r < 0.93 ? 2 : 1;
}

type SeedClient = (typeof CLIENTS)[number] & { replyRatings?: string };

async function seedClient(agencyId: string, c: SeedClient) {
  const now = Date.now();
  const slug = c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const client = await db.client.create({
    data: { agencyId, name: c.name, slug, industry: c.industry, city: "Hyderabad", color: c.color, isDemo: true },
  });
  const conn = await db.googleConnection.create({
    data: { clientId: client.id, googleEmail: `demo+${slug}@example.com`, encryptedRefreshToken: "demo", scope: "demo", status: "DEMO", lastSyncedAt: new Date() },
  });
  for (const area of c.locs) {
    const title = `${c.name} · ${area}`;
    const loc = await db.location.create({
      data: {
        clientId: client.id,
        connectionId: conn.id,
        googleAccountName: "accounts/demo-tronx",
        googleLocationName: `locations/demo-${slug}-${area.toLowerCase().replace(/\s+/g, "-")}`,
        title,
        address: `${area}, Hyderabad, Telangana`,
        isDemo: true,
        lastSyncedAt: new Date(),
      },
    });
    await db.automationRule.create({
      data: {
        locationId: loc.id,
        autoReply: c.name !== "Mirabilis",
        autoPostRatings: "4,5",
      replyRatings: c.replyRatings ?? "1,2,3,4,5",
        maxAgeDays: c.maxAgeDays ?? 30,
        tone: c.tone,
        signOff: c.signOff,
        skipSuspectedFake: true,
      },
    });
    await db.competitor.createMany({
      data: [
        { clientId: client.id, name: `Sample competitor A near ${area}`, rating: Math.round((3.9 + rand() * 0.8) * 10) / 10, reviewCount: 400 + Math.floor(rand() * 3000), notes: "Placeholder — add real competitor", isDemo: true },
        { clientId: client.id, name: `Sample competitor B near ${area}`, rating: Math.round((3.9 + rand() * 0.8) * 10) / 10, reviewCount: 200 + Math.floor(rand() * 2000), notes: "Placeholder — add real competitor", isDemo: true },
      ],
    });

    const n = 60 + Math.floor(rand() * 60);
    const rule = { tone: c.tone, signOff: c.signOff, businessName: c.name };
    const rows = [];
    for (let i = 0; i < n; i++) {
      const ageDays = Math.pow(rand(), 1.4) * 180;
      const createTime = new Date(now - ageDays * 86_400_000);
      const fakeish = rand() < 0.04;
      const rating = fakeish ? pick([1, 1, 2]) : ratingAround(c.avg);
      const comment = fakeish || rand() < 0.12 ? null : demoComment(rating, c.name, rand);
      const reviewerName = fakeish && rand() < 0.4 ? `user${Math.floor(rand() * 9000 + 1000)}` : pick(DEMO_NAMES);
      const reviewerReviewCount = fakeish ? 1 : 1 + Math.floor(rand() * 60);
      const replied = ageDays > 3 ? rand() < 0.88 : rand() < 0.3;
      const { sentiment, score } = analyzeSentiment(comment, rating);
      const review = { reviewerName, rating, comment };
      const replyText = templateReply(review, rule);
      rows.push({
        locationId: loc.id,
        googleReviewName: `accounts/demo-tronx/${loc.googleLocationName}/reviews/demo-${slug}-${i}`,
        reviewerName,
        reviewerReviewCount,
        reviewerPhotoUrl: fakeish ? null : rand() < 0.7 ? "demo" : null,
        rating,
        comment,
        createTime,
        updateTime: createTime,
        sentiment,
        sentimentScore: score,
        isDemo: true,
        ...(!(c.replyRatings ?? "1,2,3,4,5").split(",").includes(String(rating))
          ? { replyStatus: "NONE" }
          : replied
          ? { replyText, replyTime: new Date(createTime.getTime() + (2 + rand() * 46) * 3_600_000), replyStatus: "POSTED" }
          : { replyStatus: "PENDING_APPROVAL", draftReply: replyText, draftSource: "template" }),
      });
    }
    await db.review.createMany({ data: rows });

    const saved = await db.review.findMany({ where: { locationId: loc.id } });
    const bursts = burstCounts(saved);
    for (const r of saved) {
      const f = scoreFakeReview({ ...r, reviewerPhotoUrl: r.reviewerPhotoUrl, sameDayLowRatings: bursts.get(r.id) ?? 0 });
      if (f.score > 0)
        await db.review.update({
          where: { id: r.id },
          data: { fakeScore: f.score, fakeReasons: f.reasons.join("; "), flagStatus: f.suspected ? "SUSPECTED" : "NONE" },
        });
    }
  }
  await db.activity.create({ data: { agencyId, clientId: client.id, type: "CONNECTED", message: `Demo Google account connected for ${c.name} [demo]` } });

  return client;
}

/** Idempotent additions that must also reach an existing database. */
async function ensureExtras() {
  const agency = await db.agency.findUnique({ where: { slug: "tronx" } });
  if (agency && !(await db.client.findFirst({ where: { agencyId: agency.id, name: OKTOBER.name } }))) {
    await seedClient(agency.id, OKTOBER);
    console.log("Added Oktober - The Brewery.");
  }
  await applyClientLoginSeed();
}

async function main() {
  if (process.argv.includes("--logins-only")) return applyClientLoginSeed().then(() => undefined);
  if (process.argv.includes("--if-empty") && (await db.agency.count()) > 0) {
    console.log("Database already has data — skipping demo seed.");
    await ensureExtras();
    return;
  }
  console.log("Seeding DEMO data…");
  await db.agency.deleteMany({ where: { slug: "tronx" } });
  const agency = await db.agency.create({ data: { name: "TRONX — TronX Ai Smart Consultancy", slug: "tronx" } });

  const owner = await db.user.create({ data: { email: "demo@tronx.agency", name: "Tron X (demo login)", role: "OWNER", agencyId: agency.id, isDemo: true } });
  await db.user.create({ data: { email: "manager.demo@tronx.agency", name: "Demo Manager", role: "MANAGER", agencyId: agency.id, isDemo: true } });

  let first = true;
  for (const c of [...CLIENTS, OKTOBER]) {
    const client = await seedClient(agency.id, c);
    if (first) {
      await db.user.create({ data: { email: "client.demo@tronx.agency", name: "Native South (client demo)", role: "CLIENT", agencyId: agency.id, clientId: client.id, isDemo: true } });
      first = false;
    }
  }

  const clients = await db.client.findMany({ where: { agencyId: agency.id } });
  const idOf = (name: string) => clients.find((c) => c.name === name)!.id;
  const k = (metric: Widget["metric"]): Widget => ({ id: newWidgetId(), type: "kpi", metric });
  await db.dashboard.createMany({
    data: [
      { userId: owner.id, name: "Agency overview", description: "All TRONX clients at a glance", widgets: JSON.stringify(defaultWidgets()), rangeDays: 30, position: 0 },
      {
        userId: owner.id,
        name: "Bars & nightlife",
        description: "Amnesia Sky Bar + Scarlett Noir",
        clientIds: JSON.stringify([idOf("Amnesia Sky Bar"), idOf("Scarlett Noir Kitchen & Bar")]),
        widgets: JSON.stringify([k("avgRating"), k("unreplied"), k("suspected"), k("positivePct"), { id: newWidgetId(), type: "sentiment_trend" }, { id: newWidgetId(), type: "unreplied_list" }]),
        rangeDays: 90,
        position: 1,
      },
      {
        userId: owner.id,
        name: "Native South monthly",
        description: "Both Native South outlets",
        clientIds: JSON.stringify([idOf("Native South")]),
        widgets: JSON.stringify([k("avgRating"), k("total"), k("responseRate"), k("avgResponseHours"), { id: newWidgetId(), type: "rating_trend" }, { id: newWidgetId(), type: "location_table" }, { id: newWidgetId(), type: "keyword_cloud" }]),
        rangeDays: 30,
        position: 2,
      },
    ],
  });
  const count = await db.review.count();
  await ensureExtras();
  console.log(`Done: ${clients.length} demo clients, ${count} demo reviews.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());

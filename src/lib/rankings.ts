import { db } from "./db";
import { autoHandleNegatives } from "./sync";
import { PLACES_CONFIGURED, PlacesError, distanceM, placeLocation, rankKeywords, textSearch, areaFromAddress, type LatLng } from "./places";
import { aiProviderName, askAi, findMention, visibilityPrompt } from "./ai-visibility";

const DAY = 86_400_000;
const REFRESH_DAYS = 6.5;

export interface WeeklyResult { locations: number; rankChecks: number; competitors: number; aiChecks: number; policyChecked: number; remaining: number; errors: string[]; places: "ok" | "not_configured" | "error"; ai: string | null }

/**
 * Weekly refresh, run by a daily cron that only touches locations not refreshed for ~a week
 * (spreads Google calls out and stays far inside free tiers). Real data only: when Places / AI
 * aren't configured nothing is invented, and the job records why.
 */
export async function runWeeklyRefresh(opts: { budgetMs?: number; locationIds?: string[]; force?: boolean } = {}): Promise<WeeklyResult> {
  const started = Date.now();
  const budget = opts.budgetMs ?? 240_000;
  const run = await db.jobRun.create({ data: { kind: "weekly", status: "running" } });
  const out: WeeklyResult = { locations: 0, rankChecks: 0, competitors: 0, aiChecks: 0, policyChecked: 0, remaining: 0, errors: [], places: PLACES_CONFIGURED() ? "ok" : "not_configured", ai: aiProviderName() };

  // 1) DB-only: policy-check any 1–2★ reviews not yet checked (backfill for history).
  const unchecked = await db.review.groupBy({ by: ["locationId"], where: { rating: { lte: 2 }, policyCheckedAt: null }, _count: true });
  for (const u of unchecked) {
    if (Date.now() - started > budget / 3) break;
    out.policyChecked += u._count;
    await autoHandleNegatives(u.locationId, new Set());
  }

  // 2) Rankings / competitors / AI per stale location.
  const staleBefore = new Date(Date.now() - REFRESH_DAYS * DAY);
  const locs = await db.location.findMany({
    where: {
      client: { status: "ACTIVE" },
      ...(opts.locationIds ? { id: { in: opts.locationIds } } : {}),
      ...(opts.force ? {} : { NOT: { OR: [{ rankChecks: { some: { checkedAt: { gte: staleBefore } } } }, { aiChecks: { some: { checkedAt: { gte: staleBefore } } } }] } }),
    },
    include: { client: { select: { id: true, name: true, category: true, locations: { select: { placeId: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  const doPlaces = PLACES_CONFIGURED();
  const doAi = !!out.ai;
  if (!doPlaces && !doAi) {
    out.remaining = locs.length;
    await db.jobRun.update({ where: { id: run.id }, data: { status: "skipped", finishedAt: new Date(), message: `Policy-checked ${out.policyChecked} reviews. Rankings/competitors skipped: GOOGLE_PLACES_API_KEY not set. AI visibility skipped: no AI provider.` } });
    return out;
  }
  for (const loc of locs) {
    if (Date.now() - started > budget) break;
    out.locations++;
    try {
      const keywords = rankKeywords({ category: loc.client.category, primaryCategoryName: loc.primaryCategoryName, address: loc.address, custom: loc.rankKeywords });
      if (doPlaces && loc.placeId) {
        let center: LatLng | null = loc.lat != null && loc.lng != null ? { latitude: loc.lat, longitude: loc.lng } : null;
        if (!center) {
          center = await placeLocation(loc.placeId);
          if (center) await db.location.update({ where: { id: loc.id }, data: { lat: center.latitude, lng: center.longitude } });
        }
        // Ranks: IDs-only field mask (free SKU).
        for (const kw of keywords) {
          const hits = await textSearch(kw, center, { fieldMask: "places.id", radius: kw.includes("near me") ? 2000 : 5000 });
          const idx = hits.findIndex((h) => h.id === loc.placeId);
          await db.rankCheck.create({ data: { locationId: loc.id, keyword: kw, rank: idx >= 0 ? idx + 1 : null, depth: hits.length || 20 } });
          out.rankChecks++;
        }
        // Competitors: one richer search on the main category term.
        const ownIds = new Set(loc.client.locations.map((l) => l.placeId).filter(Boolean) as string[]);
        const term = keywords[0].replace(/^best /, "").replace(/ in .*$/, "").replace(/ near me$/, "");
        const hits = await textSearch(term, center, { fieldMask: "places.id,places.displayName,places.rating,places.userRatingCount,places.location", radius: 3000 });
        const now = new Date();
        const selfHit = hits.find((h) => h.id === loc.placeId);
        await db.competitorSnapshot.create({
          data: { locationId: loc.id, placeId: loc.placeId, name: loc.title, rating: selfHit?.rating ?? loc.googleAvgRating ?? null, reviewCount: selfHit?.userRatingCount ?? loc.googleTotalReviews ?? null, distanceM: 0, position: selfHit ? hits.indexOf(selfHit) + 1 : null, isSelf: true, checkedAt: now },
        });
        const comps = hits.filter((h) => !ownIds.has(h.id)).slice(0, 5);
        for (const c of comps) {
          await db.competitorSnapshot.create({
            data: { locationId: loc.id, placeId: c.id, name: c.displayName?.text ?? "Unknown", rating: c.rating ?? null, reviewCount: c.userRatingCount ?? null, distanceM: center && c.location ? distanceM(center, c.location) : null, position: hits.indexOf(c) + 1, checkedAt: now },
          });
          out.competitors++;
        }
      }
      if (doAi) {
        const { area, city } = areaFromAddress(loc.address);
        const term = (loc.primaryCategoryName ?? loc.client.category).toLowerCase();
        const prompt = visibilityPrompt(term, [area, city].filter(Boolean).join(", ") || null);
        const answer = await askAi(prompt);
        const m = findMention(answer, loc.title);
        await db.aiVisibilityCheck.create({ data: { locationId: loc.id, prompt, provider: out.ai!, mentioned: m.mentioned, position: m.position, excerpt: m.line } });
        out.aiChecks++;
      }
    } catch (e) {
      const msg = e instanceof PlacesError ? `${e.status} ${e.reason ?? ""} ${e.message}` : e instanceof Error ? e.message : String(e);
      out.errors.push(`${loc.title}: ${msg}`.slice(0, 300));
      if (e instanceof PlacesError && (e.status === 403 || e.status === 400 || e.status === 0)) {
        out.places = "error";
        break; // key/API/billing problem: stop instead of hammering the API
      }
    }
  }
  out.remaining = Math.max(0, locs.length - out.locations);
  await db.jobRun.update({
    where: { id: run.id },
    data: { status: out.errors.length ? (out.places === "error" ? "error" : "partial") : "ok", finishedAt: new Date(), message: JSON.stringify({ ...out, errors: out.errors.slice(0, 5) }).slice(0, 2000) },
  });
  return out;
}

/** Portal data: latest ranks with previous value + history, competitor comparison, AI checks. */
export async function rankingData(locIds: string[]) {
  const since = new Date(Date.now() - 120 * DAY);
  const [ranks, snaps, ai] = await Promise.all([
    db.rankCheck.findMany({ where: { locationId: { in: locIds }, checkedAt: { gte: since } }, orderBy: { checkedAt: "asc" } }),
    db.competitorSnapshot.findMany({ where: { locationId: { in: locIds }, checkedAt: { gte: since } }, orderBy: { checkedAt: "asc" } }),
    db.aiVisibilityCheck.findMany({ where: { locationId: { in: locIds }, checkedAt: { gte: since } }, orderBy: { checkedAt: "asc" } }),
  ]);
  const keywords = new Map<string, { locationId: string; keyword: string; history: { at: Date; rank: number | null }[] }>();
  for (const r of ranks) {
    const k = `${r.locationId}|${r.keyword}`;
    if (!keywords.has(k)) keywords.set(k, { locationId: r.locationId, keyword: r.keyword, history: [] });
    keywords.get(k)!.history.push({ at: r.checkedAt, rank: r.rank });
  }
  const rankRows = [...keywords.values()].map((k) => {
    const last = k.history[k.history.length - 1];
    const prev = k.history.length > 1 ? k.history[k.history.length - 2] : null;
    return { ...k, rank: last.rank, prevRank: prev?.rank ?? null, checkedAt: last.at };
  });

  // Competitors: latest snapshot per (location, place) + review velocity (reviews/month) from history.
  const byPlace = new Map<string, typeof snaps>();
  for (const s of snaps) {
    const k = `${s.locationId}|${s.placeId}`;
    if (!byPlace.has(k)) byPlace.set(k, []);
    byPlace.get(k)!.push(s);
  }
  const latestAt = new Map<string, number>();
  for (const s of snaps) latestAt.set(s.locationId, Math.max(latestAt.get(s.locationId) ?? 0, s.checkedAt.getTime()));
  const competitors = [...byPlace.values()]
    .map((h) => {
      const last = h[h.length - 1];
      const first = h.find((x) => x.reviewCount != null) ?? h[0];
      const days = (last.checkedAt.getTime() - first.checkedAt.getTime()) / DAY;
      const velocity = days >= 6 && last.reviewCount != null && first.reviewCount != null ? Math.round(((last.reviewCount - first.reviewCount) / days) * 30 * 10) / 10 : null;
      return { locationId: last.locationId, placeId: last.placeId, name: last.name, rating: last.rating, reviewCount: last.reviewCount, distanceM: last.distanceM, position: last.position, isSelf: last.isSelf, velocity, trackedSince: h[0].checkedAt, checkedAt: last.checkedAt };
    })
    .filter((c) => c.checkedAt.getTime() === latestAt.get(c.locationId))
    .sort((a, b) => Number(b.isSelf) - Number(a.isSelf) || (a.position ?? 99) - (b.position ?? 99));
  return { rankRows, competitors, ai, hasData: ranks.length > 0 || snaps.length > 0 || ai.length > 0 };
}

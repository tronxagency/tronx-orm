import { db } from "./db";
import { extractKeywords } from "./sentiment";
import { computeThemes, topThemes } from "./themes";

const IST = 330 * 60_000;
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
/** "YYYY-MM" of a date in IST */
export const istMonth = (d: Date) => new Date(d.getTime() + IST).toISOString().slice(0, 7);
export function lastMonths(n: number, now = new Date()) {
  const [y, m] = istMonth(now).split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}
export const monthStart = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1) - IST);
};

export interface MonthPoint {
  month: string;
  count: number;
  avgRating: number | null;
  replied: number;
  replyRate: number | null;
  positive: number;
  neutral: number;
  negative: number;
}

type Row = { createTime: Date; rating: number; replyStatus: string; replyTime: Date | null; sentiment: string };

export function monthly(rows: Row[], months: string[]): MonthPoint[] {
  const m = new Map(months.map((k) => [k, { count: 0, sum: 0, replied: 0, positive: 0, neutral: 0, negative: 0 }]));
  for (const r of rows) {
    const b = m.get(istMonth(r.createTime));
    if (!b) continue;
    b.count++;
    b.sum += r.rating;
    if (r.replyStatus === "POSTED") b.replied++;
    if (r.sentiment === "POSITIVE") b.positive++;
    else if (r.sentiment === "NEGATIVE") b.negative++;
    else b.neutral++;
  }
  return months.map((month) => {
    const b = m.get(month)!;
    return {
      month,
      count: b.count,
      avgRating: b.count ? round(b.sum / b.count) : null,
      replied: b.replied,
      replyRate: b.count ? Math.round((b.replied / b.count) * 100) : null,
      positive: b.positive,
      neutral: b.neutral,
      negative: b.negative,
    };
  });
}

export function avgReplyHours(rows: Row[]) {
  const h = rows.filter((r) => r.replyStatus === "POSTED" && r.replyTime).map((r) => Math.max(0, (r.replyTime!.getTime() - r.createTime.getTime()) / 3_600_000));
  return h.length ? round(h.reduce((a, b) => a + b, 0) / h.length, 1) : null;
}

function pctChange(a: number | null, b: number | null) {
  if (a === null || b === null || b === 0) return null;
  return Math.round(((a - b) / b) * 100);
}

/** Everything a client portal dashboard shows — real data only. */
export async function portalDashboard(clientId: string, category: string, locationId?: string | null) {
  const locations = await db.location.findMany({
    where: { clientId },
    orderBy: { title: "asc" },
    select: { id: true, title: true, address: true, mapsUri: true, googleTotalReviews: true, googleAvgRating: true, lastSyncedAt: true },
  });
  const loc = locationId ? locations.find((l) => l.id === locationId) ?? null : null;
  const locIds = loc ? [loc.id] : locations.map((l) => l.id);
  const where = { locationId: { in: locIds } };

  const months = lastMonths(12);
  const since = monthStart(months[0]);
  const [agg, replied, dist, pending, rows, textRows, recent] = await Promise.all([
    db.review.aggregate({ where, _count: true, _avg: { rating: true } }),
    db.review.count({ where: { ...where, replyStatus: "POSTED" } }),
    db.review.groupBy({ by: ["rating"], where, _count: true }),
    db.review.count({ where: { ...where, draftReply: { not: null }, replyStatus: { not: "POSTED" } } }),
    db.review.findMany({ where: { ...where, createTime: { gte: since } }, select: { createTime: true, rating: true, replyStatus: true, replyTime: true, sentiment: true } }),
    db.review.findMany({ where: { ...where, comment: { not: null } }, orderBy: { createTime: "desc" }, take: 5000, select: { rating: true, comment: true } }),
    db.review.findMany({
      where,
      orderBy: { createTime: "desc" },
      take: 8,
      select: { id: true, reviewerName: true, rating: true, comment: true, createTime: true, replyText: true, replyTime: true, replyStatus: true, location: { select: { title: true } } },
    }),
  ]);

  const trend = monthly(rows, months);
  const cur = trend[trend.length - 1];
  const prev = trend[trend.length - 2];
  const curRows = rows.filter((r) => istMonth(r.createTime) === cur.month);
  const prevRows = rows.filter((r) => istMonth(r.createTime) === prev.month);
  const themes = computeThemes(textRows, category);
  const total = agg._count;
  const gl = (loc ? [loc] : locations).filter((l) => l.googleTotalReviews && l.googleAvgRating);
  const gTotal = gl.reduce((s, l) => s + (l.googleTotalReviews ?? 0), 0);
  const googleRating = gTotal ? round(gl.reduce((s, l) => s + (l.googleAvgRating ?? 0) * (l.googleTotalReviews ?? 0), 0) / gTotal, 1) : null;
  const sentimentTotals = rows.reduce((a, r) => ({ ...a, [r.sentiment]: (a[r.sentiment] ?? 0) + 1 }), {} as Record<string, number>);

  return {
    locations,
    location: loc,
    total,
    googleTotal: gTotal || null,
    googleRating,
    avgRating: agg._avg.rating ? round(agg._avg.rating) : null,
    replied,
    replyRate: total ? Math.round((replied / total) * 100) : null,
    unreplied: total - replied,
    pendingDrafts: pending,
    avgReplyHours12m: avgReplyHours(rows),
    distribution: [5, 4, 3, 2, 1].map((rating) => ({ rating, count: dist.find((d) => d.rating === rating)?._count ?? 0 })),
    trend,
    sentiment12m: { positive: sentimentTotals.POSITIVE ?? 0, neutral: sentimentTotals.NEUTRAL ?? 0, negative: sentimentTotals.NEGATIVE ?? 0 },
    themes,
    top: topThemes(themes),
    keywords: {
      positive: extractKeywords(textRows.filter((r) => r.rating >= 4).map((r) => r.comment), 12),
      negative: extractKeywords(textRows.filter((r) => r.rating > 0 && r.rating <= 2).map((r) => r.comment), 12),
    },
    mom: {
      month: cur.month,
      prevMonth: prev.month,
      count: cur.count,
      prevCount: prev.count,
      countChange: pctChange(cur.count, prev.count),
      avgRating: cur.avgRating,
      prevAvgRating: prev.avgRating,
      replyRate: cur.replyRate,
      prevReplyRate: prev.replyRate,
      replyHours: avgReplyHours(curRows),
      prevReplyHours: avgReplyHours(prevRows),
    },
    recent,
  };
}

export type PortalDashboard = Awaited<ReturnType<typeof portalDashboard>>;

/** One IST calendar month for a client (optionally one location), with previous-month comparison. */
export async function portalMonthReport(clientId: string, category: string, month: string, locationId?: string | null) {
  const locations = await db.location.findMany({ where: { clientId }, orderBy: { title: "asc" }, select: { id: true, title: true, address: true } });
  const loc = locationId ? locations.find((l) => l.id === locationId) ?? null : null;
  const locIds = loc ? [loc.id] : locations.map((l) => l.id);
  const [y, m] = month.split("-").map(Number);
  const prevMonth = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const nextMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  const from = monthStart(prevMonth);
  const to = monthStart(nextMonth);
  const reviews = await db.review.findMany({
    where: { locationId: { in: locIds }, createTime: { gte: from, lt: to } },
    orderBy: { createTime: "desc" },
    select: { id: true, reviewerName: true, rating: true, comment: true, createTime: true, replyText: true, replyTime: true, replyStatus: true, sentiment: true, location: { select: { title: true } } },
  });
  const cur = reviews.filter((r) => istMonth(r.createTime) === month);
  const prev = reviews.filter((r) => istMonth(r.createTime) === prevMonth);
  const [pc, pp] = monthly(reviews, [prevMonth, month]).reverse();
  const themes = computeThemes(cur, category);
  return {
    month,
    prevMonth,
    locations,
    location: loc,
    reviews: cur,
    cur: { ...pc, replyHours: avgReplyHours(cur) },
    prev: { ...pp, replyHours: avgReplyHours(prev) },
    distribution: [5, 4, 3, 2, 1].map((rating) => ({ rating, count: cur.filter((r) => r.rating === rating).length })),
    themes,
    top: topThemes(themes),
  };
}

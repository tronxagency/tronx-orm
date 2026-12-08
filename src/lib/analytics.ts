import { extractKeywords } from "./sentiment";

export interface AReview {
  id: string;
  rating: number;
  comment: string | null;
  createTime: Date;
  replyTime: Date | null;
  replyStatus: string;
  sentiment: string;
  sentimentScore: number;
  flagStatus: string;
  reviewerName: string;
  location: { id: string; title: string; client: { id: string; name: string; color: string } };
}

export interface Analytics {
  total: number;
  avgRating: number;
  responseRate: number; // 0–100
  avgResponseHours: number | null;
  unreplied: number;
  pendingApproval: number;
  suspected: number;
  positivePct: number;
  negativePct: number;
  distribution: { rating: number; count: number }[];
  trend: { date: string; count: number; avgRating: number; sentiment: number }[];
  keywords: { word: string; count: number }[];
  leaderboard: { clientId: string; name: string; color: string; count: number; avgRating: number; responseRate: number; unreplied: number }[];
  locations: { locationId: string; title: string; client: string; count: number; avgRating: number; responseRate: number; unreplied: number }[];
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

function bucketKey(d: Date, byWeek: boolean) {
  const x = new Date(d);
  if (byWeek) {
    const day = (x.getUTCDay() + 6) % 7;
    x.setUTCDate(x.getUTCDate() - day);
  }
  return x.toISOString().slice(0, 10);
}

export function computeAnalytics(reviews: AReview[], rangeDays: number): Analytics {
  const total = reviews.length;
  const rated = reviews.filter((r) => r.rating > 0);
  const avgRating = rated.length ? round(rated.reduce((s, r) => s + r.rating, 0) / rated.length) : 0;
  const replied = reviews.filter((r) => r.replyStatus === "POSTED");
  const responseTimes = replied.filter((r) => r.replyTime).map((r) => (r.replyTime!.getTime() - r.createTime.getTime()) / 3_600_000);
  const byWeek = rangeDays > 60;

  const buckets = new Map<string, { count: number; sum: number; sent: number }>();
  for (const r of reviews) {
    const k = bucketKey(r.createTime, byWeek);
    const b = buckets.get(k) ?? { count: 0, sum: 0, sent: 0 };
    b.count++;
    b.sum += r.rating;
    b.sent += r.sentimentScore;
    buckets.set(k, b);
  }
  const trend = [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, b]) => ({ date, count: b.count, avgRating: round(b.sum / b.count), sentiment: round(b.sent / b.count) }));

  const group = <K extends string>(keyOf: (r: AReview) => K) => {
    const m = new Map<K, AReview[]>();
    for (const r of reviews) m.set(keyOf(r), [...(m.get(keyOf(r)) ?? []), r]);
    return m;
  };
  const summarize = (rs: AReview[]) => ({
    count: rs.length,
    avgRating: rs.length ? round(rs.reduce((s, r) => s + r.rating, 0) / rs.length) : 0,
    responseRate: rs.length ? Math.round((rs.filter((r) => r.replyStatus === "POSTED").length / rs.length) * 100) : 0,
    unreplied: rs.filter((r) => r.replyStatus !== "POSTED").length,
  });

  const leaderboard = [...group((r) => r.location.client.id).values()]
    .map((rs) => ({ clientId: rs[0].location.client.id, name: rs[0].location.client.name, color: rs[0].location.client.color, ...summarize(rs) }))
    .sort((a, b) => b.avgRating - a.avgRating || b.count - a.count);
  const locations = [...group((r) => r.location.id).values()]
    .map((rs) => ({ locationId: rs[0].location.id, title: rs[0].location.title, client: rs[0].location.client.name, ...summarize(rs) }))
    .sort((a, b) => a.client.localeCompare(b.client));

  return {
    total,
    avgRating,
    responseRate: total ? Math.round((replied.length / total) * 100) : 0,
    avgResponseHours: responseTimes.length ? round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length, 1) : null,
    unreplied: reviews.filter((r) => r.replyStatus !== "POSTED").length,
    pendingApproval: reviews.filter((r) => r.replyStatus === "PENDING_APPROVAL").length,
    suspected: reviews.filter((r) => r.flagStatus === "SUSPECTED").length,
    positivePct: total ? Math.round((reviews.filter((r) => r.sentiment === "POSITIVE").length / total) * 100) : 0,
    negativePct: total ? Math.round((reviews.filter((r) => r.sentiment === "NEGATIVE").length / total) * 100) : 0,
    distribution: [5, 4, 3, 2, 1].map((rating) => ({ rating, count: reviews.filter((r) => r.rating === rating).length })),
    trend,
    keywords: extractKeywords(reviews.map((r) => r.comment), 30),
    leaderboard,
    locations,
  };
}

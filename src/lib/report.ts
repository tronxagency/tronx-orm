import { db } from "./db";
import { computeAnalytics } from "./analytics";

export function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) throw new Error("month must be YYYY-MM");
  // IST month boundaries (UTC+5:30)
  const from = new Date(Date.UTC(y, m - 1, 1) - 330 * 60_000);
  const to = new Date(Date.UTC(y, m, 1) - 330 * 60_000 - 1);
  return { from, to };
}

export async function clientReport(clientId: string, from: Date, to: Date) {
  const client = await db.client.findUniqueOrThrow({ where: { id: clientId }, include: { locations: true, competitors: true } });
  const reviews = await db.review.findMany({
    where: { location: { clientId }, createTime: { gte: from, lte: to } },
    orderBy: { createTime: "desc" },
    include: { location: { select: { id: true, title: true, client: { select: { id: true, name: true, color: true } } } } },
  });
  const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86_400_000));
  return { client, reviews, analytics: computeAnalytics(reviews, days) };
}

function csvCell(v: unknown) {
  const s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]) {
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}

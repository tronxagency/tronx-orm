import { db } from "./db";

const PG = () => (process.env.DATABASE_URL ?? "").startsWith("postgres");
export const REVIEW_SELECT = {
  id: true,
  reviewerName: true,
  rating: true,
  comment: true,
  createTime: true,
  replyText: true,
  replyTime: true,
  replyStatus: true,
  draftReply: true,
  draftSource: true,
  replyError: true,
  replyEditedAt: true,
  flagState: true,
  flagReason: true,
  flagNotes: true,
  flaggedAt: true,
  reportedAt: true,
  flagClosedAt: true,
  flaggedBy: true,
  policyVerdict: true,
  policyCategory: true,
  policyReasons: true,
  location: { select: { title: true, mapsUri: true, placeId: true } },
} as const;

export type ReviewFilter = { loc?: string; q?: string; rating?: number; status?: string; view?: "all" | "negative" };

/** Where-clause for a client's reviews (always scoped to clientId; loc must belong to the client). */
export function reviewWhere(clientId: string, locIds: string[], f: ReviewFilter) {
  const loc = f.loc && locIds.includes(f.loc) ? f.loc : undefined;
  const q = f.q?.trim().slice(0, 100);
  const and: object[] = [{ location: { clientId } }];
  if (loc) and.push({ locationId: loc });
  if (q) {
    const c = PG() ? { contains: q, mode: "insensitive" as const } : { contains: q };
    and.push({ OR: [{ comment: c }, { reviewerName: c }, { replyText: c }] });
  }
  if (f.rating) and.push({ rating: f.rating });
  const s = f.status;
  if (f.view === "negative") {
    // Negative & Flagged: every 1–2★ review plus anything flagged/reported at any rating.
    if (s === "flagged") and.push({ flagState: { in: ["FLAGGED", "REPORTED"] } });
    else if (s === "recommended") and.push({ policyVerdict: "RECOMMEND_REPORT", flagState: { notIn: ["RESOLVED", "DISMISSED"] } });
    else if (s === "resolved") and.push({ flagState: { in: ["RESOLVED", "DISMISSED"] } });
    else {
      and.push({ OR: [{ rating: { in: [1, 2] } }, { flagState: { in: ["FLAGGED", "REPORTED"] } }] });
      if (s === "unreplied") and.push({ replyStatus: { not: "POSTED" }, flagState: { notIn: ["RESOLVED", "DISMISSED"] } });
      if (s === "replied") and.push({ replyStatus: "POSTED" });
    }
  } else {
    if (s === "unreplied") and.push({ replyStatus: { not: "POSTED" } });
    if (s === "replied") and.push({ replyStatus: "POSTED" });
    if (s === "drafts") and.push({ draftReply: { not: null } });
  }
  return { AND: and };
}

export async function negativeCounts(clientId: string, locIds?: string[]) {
  const base = { location: { clientId }, ...(locIds ? { locationId: { in: locIds } } : {}) };
  const [unreplied, flagged, total, recommended] = await Promise.all([
    db.review.count({ where: { ...base, rating: { in: [1, 2] }, replyStatus: { not: "POSTED" }, flagState: { notIn: ["RESOLVED", "DISMISSED"] } } }),
    db.review.count({ where: { ...base, flagState: { in: ["FLAGGED", "REPORTED"] } } }),
    db.review.count({ where: { ...base, rating: { in: [1, 2] } } }),
    db.review.count({ where: { ...base, policyVerdict: "RECOMMEND_REPORT", flagState: { notIn: ["RESOLVED", "DISMISSED"] } } }),
  ]);
  return { unreplied, flagged, total, recommended };
}

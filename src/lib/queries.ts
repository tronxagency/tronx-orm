import { db } from "./db";
import { clientScope, type CurrentUser } from "./session";
import type { AReview } from "./analytics";

export interface ReviewFilter {
  clientIds?: string[];
  locationIds?: string[];
  rangeDays?: number; // 0 = all time
  from?: Date;
  to?: Date;
}

export function reviewWhere(user: CurrentUser, f: ReviewFilter) {
  const from = f.from ?? (f.rangeDays ? new Date(Date.now() - f.rangeDays * 86_400_000) : undefined);
  return {
    // AND (never spread) so a CLIENT user can't widen their scope via filters.
    location: {
      AND: [
        { client: clientScope(user) },
        ...(f.clientIds?.length ? [{ clientId: { in: f.clientIds } }] : []),
        ...(f.locationIds?.length ? [{ id: { in: f.locationIds } }] : []),
      ],
    },
    ...(from || f.to ? { createTime: { ...(from ? { gte: from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
  };
}

export async function loadReviews(user: CurrentUser, f: ReviewFilter): Promise<(AReview & { locationId: string; draftReply: string | null; replyText: string | null; fakeReasons: string | null; fakeScore: number; isDemo: boolean })[]> {
  // CLIENT users can never widen scope beyond their own client.
  return db.review.findMany({
    where: reviewWhere(user, f),
    orderBy: { createTime: "desc" },
    include: { location: { select: { id: true, title: true, client: { select: { id: true, name: true, color: true } } } } },
  });
}

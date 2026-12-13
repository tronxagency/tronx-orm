import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { reviewForClient } from "@/lib/portal-ops";
import { portalRoute } from "@/lib/portal-api";

/** GET reply history for one of the signed-in client's reviews. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/portal/reviews/[id]/history">) {
  const { id } = await ctx.params;
  return portalRoute(req, async (user) => {
    const { review } = await reviewForClient(user, id);
    const revisions = await db.replyRevision.findMany({ where: { reviewId: review.id }, orderBy: { createdAt: "desc" }, take: 20, select: { action: true, text: true, actor: true, createdAt: true } });
    return { ok: true, revisions };
  });
}

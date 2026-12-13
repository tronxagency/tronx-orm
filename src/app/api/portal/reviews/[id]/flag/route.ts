import type { NextRequest } from "next/server";
import { flagReview, type FlagAction } from "@/lib/portal-ops";
import { portalRoute } from "@/lib/portal-api";

/** POST { action: flag|reported|resolve|dismiss|reopen|clear, reason?, notes? } */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/portal/reviews/[id]/flag">) {
  const { id } = await ctx.params;
  return portalRoute(req, (user, body) => flagReview(user, id, String(body.action ?? "") as FlagAction, { reason: body.reason, notes: body.notes }));
}

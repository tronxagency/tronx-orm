import type { NextRequest } from "next/server";
import { generateDraft, PortalError, publishReply, rejectDraft, saveDraft } from "@/lib/portal-ops";
import { portalRoute } from "@/lib/portal-api";

export const maxDuration = 60;

/** POST { action: "publish" | "draft" | "reject" | "generate", text? } — publish/edit live reply, save/reject draft, AI draft. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/portal/reviews/[id]/reply">) {
  const { id } = await ctx.params;
  return portalRoute(req, async (user, body) => {
    switch (body.action) {
      case "publish":
        return publishReply(user, id, body.text);
      case "draft":
        return saveDraft(user, id, body.text);
      case "reject":
        return rejectDraft(user, id);
      case "generate":
        return generateDraft(user, id);
      default:
        throw new PortalError("Unknown action.", 400);
    }
  });
}

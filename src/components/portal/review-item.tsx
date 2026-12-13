import { FlagBadge, FlagControls } from "./flag-controls";
import { ReplyEditor } from "./reply-editor";
import { ReviewCard } from "./bits";
import { fmtDate } from "@/lib/utils";
import { POLICY_LABEL } from "@/lib/policy-check";

type Item = {
  id: string; reviewerName: string; rating: number; comment: string | null; createTime: Date; replyText: string | null; replyTime: Date | null; replyStatus: string;
  draftReply: string | null; draftSource: string | null; replyError: string | null; replyEditedAt: Date | null;
  flagState: string; flagReason: string | null; flagNotes: string | null; flaggedAt: Date | null; reportedAt: Date | null; flagClosedAt: Date | null;
  flaggedBy?: string | null; policyVerdict?: string | null; policyCategory?: string | null; policyReasons?: string | null;
  location: { title: string; mapsUri: string | null; placeId: string | null };
};

export function PortalReviewItem({ r, canAct, color, showLocation }: { r: Item; canAct: boolean; color: string; showLocation?: boolean }) {
  const maps = r.location.mapsUri ?? (r.location.placeId ? `https://www.google.com/maps/place/?q=place_id:${r.location.placeId}` : null);
  return (
    <ReviewCard r={r} showLocation={showLocation}>
      {(r.flagState !== "NONE" || r.replyEditedAt || r.policyVerdict === "RECOMMEND_REPORT" || (r.rating <= 2 && r.replyStatus !== "POSTED")) && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
          {r.rating <= 2 && r.replyStatus !== "POSTED" && r.flagState === "NONE" && <span className="badge bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">Negative · needs a reply</span>}
          {r.policyVerdict === "RECOMMEND_REPORT" && !["RESOLVED", "DISMISSED"].includes(r.flagState) && (
            <span className="badge bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" title={r.policyReasons ?? ""}>Recommended to report{r.policyCategory ? ` · ${POLICY_LABEL[r.policyCategory as keyof typeof POLICY_LABEL] ?? r.policyCategory}` : ""}</span>
          )}
          <FlagBadge state={r.flagState} reason={r.flagReason} />
          {r.flaggedAt && <span>{r.flaggedBy === "automation" ? "auto-flagged" : "flagged"} {fmtDate(r.flaggedAt)}</span>}
          {r.reportedAt && <span>· reported {fmtDate(r.reportedAt)}</span>}
          {r.flagClosedAt && <span>· closed {fmtDate(r.flagClosedAt)}</span>}
          {r.replyEditedAt && <span>· reply edited {fmtDate(r.replyEditedAt, true)} IST</span>}
          {r.flagNotes && <span className="w-full italic">Note: {r.flagNotes}</span>}
        </div>
      )}
      <ReplyEditor
        review={{ id: r.id, replyText: r.replyText, replyStatus: r.replyStatus, draftReply: r.draftReply, draftSource: r.draftSource, replyError: r.replyError, replyEditedAt: r.replyEditedAt?.toISOString() ?? null }}
        canAct={canAct}
        color={color}
      />
      <FlagControls reviewId={r.id} state={r.flagState} rating={r.rating} mapsUrl={maps} canAct={canAct} recommended={r.policyVerdict === "RECOMMEND_REPORT" ? r.policyCategory ?? "OTHER" : null} />
    </ReviewCard>
  );
}

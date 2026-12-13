import { FlagBadge, FlagControls } from "./flag-controls";
import { ReplyEditor } from "./reply-editor";
import { ReviewCard } from "./bits";
import { fmtDate } from "@/lib/utils";

type Item = {
  id: string; reviewerName: string; rating: number; comment: string | null; createTime: Date; replyText: string | null; replyTime: Date | null; replyStatus: string;
  draftReply: string | null; draftSource: string | null; replyError: string | null; replyEditedAt: Date | null;
  flagState: string; flagReason: string | null; flagNotes: string | null; flaggedAt: Date | null; reportedAt: Date | null; flagClosedAt: Date | null;
  location: { title: string; mapsUri: string | null; placeId: string | null };
};

export function PortalReviewItem({ r, canAct, color, showLocation }: { r: Item; canAct: boolean; color: string; showLocation?: boolean }) {
  const maps = r.location.mapsUri ?? (r.location.placeId ? `https://www.google.com/maps/place/?q=place_id:${r.location.placeId}` : null);
  return (
    <ReviewCard r={r} showLocation={showLocation}>
      {(r.flagState !== "NONE" || r.replyEditedAt || (r.rating <= 2 && r.replyStatus !== "POSTED")) && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
          {r.rating <= 2 && r.replyStatus !== "POSTED" && r.flagState === "NONE" && <span className="badge bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">Negative · needs a reply</span>}
          <FlagBadge state={r.flagState} reason={r.flagReason} />
          {r.flaggedAt && <span>flagged {fmtDate(r.flaggedAt)}</span>}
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
      <FlagControls reviewId={r.id} state={r.flagState} rating={r.rating} mapsUrl={maps} canAct={canAct} />
    </ReviewCard>
  );
}

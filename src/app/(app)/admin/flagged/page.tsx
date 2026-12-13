import Link from "next/link";
import { PageHeader, Stars } from "@/components/ui";
import { db } from "@/lib/db";
import { FLAG_REASONS } from "@/lib/portal-ops";
import { fmtDate } from "@/lib/utils";
import { POLICY_LABEL } from "@/lib/policy-check";
import { adminFlagAction } from "../../../admin-portal-actions";
import { requireAdminPage } from "../guard";

export const metadata = { title: "Flagged reviews" };

const VIEWS = { open: ["FLAGGED", "REPORTED"], closed: ["RESOLVED", "DISMISSED"] } as const;

export default async function AdminFlagged({ searchParams }: PageProps<"/admin/flagged">) {
  const sp = await searchParams;
  const user = await requireAdminPage();
  const view = sp.view === "closed" ? "closed" : sp.view === "recommended" ? "recommended" : "open";
  const scope = { location: { client: { agencyId: user.agencyId } } };
  const where = view === "recommended" ? { ...scope, policyVerdict: "RECOMMEND_REPORT", flagState: { notIn: [...VIEWS.closed] } } : { ...scope, flagState: { in: [...VIEWS[view]] } };
  const [reviews, open, closed, recommended] = await Promise.all([
    db.review.findMany({ where, orderBy: [{ flaggedAt: "desc" }, { createTime: "desc" }], take: 100, include: { location: { select: { title: true, mapsUri: true, client: { select: { id: true, name: true, slug: true } } } } } }),
    db.review.count({ where: { ...scope, flagState: { in: [...VIEWS.open] } } }),
    db.review.count({ where: { ...scope, flagState: { in: [...VIEWS.closed] } } }),
    db.review.count({ where: { ...scope, policyVerdict: "RECOMMEND_REPORT", flagState: { notIn: [...VIEWS.closed] } } }),
  ]);
  return (
    <>
      <PageHeader
        title="Flagged reviews"
        subtitle="Every review a client (or TronX) flagged for reporting to Google. Google has no report API: open the review on Maps → ⋮ → Report review, then update the status here."
        actions={<><Link className="btn" href="/admin">Admin</Link><Link className="btn" href="/admin/automation">Automation</Link></>}
      />
      <div className="mb-3 flex gap-2 text-sm">
        <Link href="?view=open" className={`btn ${view === "open" ? "btn-primary" : ""}`}>Open ({open})</Link>
        <Link href="?view=recommended" className={`btn ${view === "recommended" ? "btn-primary" : ""}`}>Recommended to report ({recommended})</Link>
        <Link href="?view=closed" className={`btn ${view === "closed" ? "btn-primary" : ""}`}>Resolved / dismissed ({closed})</Link>
      </div>
      <div className="space-y-3">
        {reviews.map((r) => (
          <div key={r.id} className="card space-y-2 p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <Link className="font-semibold hover:underline" href={`/admin/clients/${r.location.client.id}`}>{r.location.client.name}</Link>
              <span className="text-zinc-500">{r.location.title}</span>
              <Stars rating={r.rating} />
              <span className="text-zinc-500">{r.reviewerName} · {fmtDate(r.createTime)}</span>
              {r.policyVerdict === "RECOMMEND_REPORT" && <span className="badge bg-violet-100 text-violet-800" title={r.policyReasons ?? ""}>recommended to report · {r.policyCategory ? POLICY_LABEL[r.policyCategory as keyof typeof POLICY_LABEL] ?? r.policyCategory : ""}</span>}
              <span className="badge ml-auto bg-amber-100 text-amber-800">{r.flagState === "NONE" ? "not flagged" : r.flagState.toLowerCase()}{r.flaggedBy === "automation" ? " · auto" : ""}</span>
            </div>
            <p className="text-sm">{r.comment ?? <i className="text-zinc-400">rating only</i>}</p>
            <p className="text-xs text-zinc-500">
              Reason: <b>{r.flagReason ? FLAG_REASONS[r.flagReason as keyof typeof FLAG_REASONS] ?? r.flagReason : "—"}</b> · flagged by {r.flaggedBy ?? "—"} {r.flaggedAt ? `on ${fmtDate(r.flaggedAt, true)} IST` : ""}
              {r.reportedAt ? ` · reported ${fmtDate(r.reportedAt, true)} IST` : ""}
              {r.flagClosedAt ? ` · closed ${fmtDate(r.flagClosedAt, true)} IST` : ""}
            </p>
            {r.flagNotes && <p className="rounded bg-zinc-50 p-2 text-xs dark:bg-zinc-900">Notes: {r.flagNotes}</p>}
            <div className="flex flex-wrap items-center gap-2">
              {r.location.mapsUri && <a className="btn px-2 py-1 text-xs" href={r.location.mapsUri} target="_blank" rel="noreferrer">Open on Google Maps ↗</a>}
              <a className="btn px-2 py-1 text-xs" href={`/p/${r.location.client.slug}/negative?f=flagged`}>Client portal</a>
              {r.policyReasons && <span className="text-xs text-violet-700">Auto-check: {r.policyReasons}</span>}
              {(view !== "closed" ? (r.flagState === "NONE" ? [["flag", "Flag it"]] : r.flagState === "FLAGGED" ? [["reported", "Mark reported to Google"], ["resolve", "Resolved (removed)"], ["dismiss", "Dismiss"]] : [["resolve", "Resolved (removed)"], ["dismiss", "Google kept it"]]) : [["reopen", "Reopen"]]).map(([a, l]) => (
                <form key={a} action={adminFlagAction}>
                  <input type="hidden" name="reviewId" value={r.id} />
                  <input type="hidden" name="action" value={a} />
                  <button className="btn px-2 py-1 text-xs">{l}</button>
                </form>
              ))}
            </div>
          </div>
        ))}
        {!reviews.length && <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500">{view === "open" ? "No open flags. When a client flags a review it appears here." : "Nothing resolved yet."}</p>}
      </div>
    </>
  );
}

import Link from "next/link";
import { PortalShell } from "@/components/portal/portal-shell";
import { PortalReviewItem } from "@/components/portal/review-item";
import { Empty } from "@/components/ui";
import { db } from "@/lib/db";
import { requirePortal } from "@/lib/portal";
import { REVIEW_SELECT, negativeCounts, reviewWhere } from "@/lib/portal-reviews";

export const metadata = { title: "Negative & Flagged" };
const PAGE = 20;

export default async function PortalNegative({ params, searchParams }: PageProps<"/p/[slug]/negative">) {
  const { slug } = await params;
  const sp = await searchParams;
  const access = await requirePortal(slug, "/negative");
  const { client, user } = access;
  const locations = await db.location.findMany({ where: { clientId: client.id }, orderBy: { title: "asc" }, select: { id: true, title: true, address: true } });
  const loc = typeof sp.loc === "string" && locations.some((l) => l.id === sp.loc) ? sp.loc : undefined;
  const status = typeof sp.f === "string" && ["unreplied", "replied", "flagged", "recommended", "resolved"].includes(sp.f) ? sp.f : "all";
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const where = reviewWhere(client.id, locations.map((l) => l.id), { loc, status, view: "negative" });
  const [count, reviews, neg] = await Promise.all([
    db.review.count({ where }),
    db.review.findMany({ where, orderBy: { createTime: "desc" }, skip: (page - 1) * PAGE, take: PAGE, select: REVIEW_SELECT }),
    negativeCounts(client.id, loc ? [loc] : undefined),
  ]);
  const href = (o: { f?: string; page?: number }) => {
    const p = new URLSearchParams();
    if (loc) p.set("loc", loc);
    const f = "f" in o ? o.f : status === "all" ? undefined : status;
    if (f) p.set("f", f);
    if (o.page && o.page > 1) p.set("page", String(o.page));
    return `/p/${client.slug}/negative${p.size ? `?${p}` : ""}`;
  };
  const pages = Math.max(1, Math.ceil(count / PAGE));
  const canAct = user.role === "CLIENT" && !access.staff;
  const chip = (active: boolean) => `badge cursor-pointer px-3 py-1 ${active ? "text-white" : "bg-white text-zinc-600 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700"}`;

  return (
    <PortalShell access={access} tab="negative" locations={locations} loc={loc} alerts={neg.unreplied}>
      <div className="space-y-3">
        <div>
          <h2 className="text-xl font-semibold">Negative &amp; Flagged</h2>
          <p className="text-sm text-zinc-500">Every 1★ and 2★ review, plus any review you or TronX flagged, so nothing negative is missed.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="card p-3"><div className="text-[11px] uppercase tracking-wide text-zinc-500">Unreplied 1–2★</div><div className={`text-2xl font-semibold ${neg.unreplied ? "text-rose-600" : ""}`}>{neg.unreplied}</div></div>
          <div className="card p-3"><div className="text-[11px] uppercase tracking-wide text-zinc-500">Flagged / reported</div><div className="text-2xl font-semibold">{neg.flagged}</div></div>
          <div className="card p-3"><div className="text-[11px] uppercase tracking-wide text-zinc-500">Recommended to report</div><div className={`text-2xl font-semibold ${neg.recommended ? "text-violet-600" : ""}`}>{neg.recommended}</div></div>
          <div className="card p-3"><div className="text-[11px] uppercase tracking-wide text-zinc-500">All 1–2★</div><div className="text-2xl font-semibold">{neg.total}</div></div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[["all", "All negative"], ["unreplied", "Unreplied"], ["replied", "Replied"], ["flagged", "Flagged / Reported"], ["recommended", "Recommended to report"], ["resolved", "Resolved / Dismissed"]].map(([k, l]) => (
            <Link key={k} href={href({ f: k === "all" ? undefined : k })} className={chip(status === k)} style={status === k ? { background: client.color } : undefined}>{l}</Link>
          ))}
        </div>
        <details className="card p-3 text-sm">
          <summary className="cursor-pointer font-medium">How flagging &amp; reporting works</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-zinc-600 dark:text-zinc-400">
            <li>Every new 1★ review is <b>auto-flagged</b> here and in TronX&apos;s queue. An automatic check marks clear policy violations (spam, fake / never visited, off-topic, profanity, conflict of interest) as <b>Recommended to report</b>. Genuine complaints are never reported; they get a calm reply.</li>
            <li>Click <b>Flag / Report review</b> and choose a reason (spam/fake, conflict of interest, off-topic, profanity, never visited, other). TronX is notified in its Flagged Reviews queue.</li>
            <li>Google has no API for reporting, so open the review on Google (<b>Open on Google to report</b>) → ⋮ next to the review → <b>Report review</b>, then click <b>I reported it to Google</b>.</li>
            <li>When Google decides, mark it <b>resolved</b> (removed) or <b>dismissed</b> (kept). A calm, polite public reply is still the best response to a genuine complaint.</li>
          </ol>
        </details>
        <p className="text-xs text-zinc-500">{count.toLocaleString("en-IN")} reviews</p>
      </div>
      {reviews.length === 0 ? (
        <Empty>{status === "all" ? "No negative or flagged reviews. 🎉" : "Nothing in this filter."}</Empty>
      ) : (
        <div className="space-y-3">{reviews.map((r) => <PortalReviewItem key={r.id} r={r} canAct={canAct} color={client.color} showLocation={!loc && locations.length > 1} />)}</div>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-2 text-sm">
          {page > 1 && <Link className="btn" href={href({ page: page - 1 })}>← Newer</Link>}
          <span className="text-zinc-500">Page {page} of {pages.toLocaleString("en-IN")}</span>
          {page < pages && <Link className="btn" href={href({ page: page + 1 })}>Older →</Link>}
        </div>
      )}
    </PortalShell>
  );
}

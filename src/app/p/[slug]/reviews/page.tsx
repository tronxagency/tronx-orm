import Link from "next/link";
import { PortalShell } from "@/components/portal/portal-shell";
import { ReviewCard } from "@/components/portal/bits";
import { ReviewActions } from "@/components/portal/review-actions";
import { Empty } from "@/components/ui";
import { db } from "@/lib/db";
import { requirePortal } from "@/lib/portal";

export const metadata = { title: "Reviews" };
const PAGE = 20;

export default async function PortalReviews({ params, searchParams }: PageProps<"/p/[slug]/reviews">) {
  const { slug } = await params;
  const sp = await searchParams;
  const access = await requirePortal(slug, "/reviews");
  const { client, user } = access;
  const locations = await db.location.findMany({ where: { clientId: client.id }, orderBy: { title: "asc" }, select: { id: true, title: true, address: true } });
  const loc = typeof sp.loc === "string" && locations.some((l) => l.id === sp.loc) ? sp.loc : undefined;
  const filter = typeof sp.f === "string" ? sp.f : "all";
  const rating = Number(sp.r) || 0;
  const page = Math.max(1, Number(sp.page) || 1);
  const where = {
    location: { clientId: client.id, ...(loc ? { id: loc } : {}) },
    ...(filter === "unreplied" ? { replyStatus: { not: "POSTED" } } : filter === "replied" ? { replyStatus: "POSTED" } : filter === "drafts" ? { draftReply: { not: null }, replyStatus: { not: "POSTED" } } : {}),
    ...(rating ? { rating } : {}),
  };
  const [count, reviews] = await Promise.all([
    db.review.count({ where }),
    db.review.findMany({
      where,
      orderBy: { createTime: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: { id: true, reviewerName: true, rating: true, comment: true, createTime: true, replyText: true, replyTime: true, replyStatus: true, draftReply: true, clientApprovedAt: true, location: { select: { title: true } } },
    }),
  ]);
  const qs = (o: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const all = { loc, f: filter === "all" ? undefined : filter, r: rating || undefined, page: undefined as number | undefined, ...o };
    for (const [k, v] of Object.entries(all)) if (v !== undefined && v !== "" && v !== 0) p.set(k, String(v));
    return p.size ? `?${p}` : "";
  };
  const pages = Math.max(1, Math.ceil(count / PAGE));
  const chip = (active: boolean) => `badge cursor-pointer px-3 py-1 ${active ? "text-white" : "bg-white text-zinc-600 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700"}`;

  return (
    <PortalShell access={access} tab="reviews" locations={locations} loc={loc}>
      <div className="space-y-2">
        <h2 className="text-xl font-semibold">Reviews</h2>
        <p className="text-sm text-zinc-500">
          Suggest or approve a reply and our team will post it for you. Nothing is posted to Google automatically.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {[["all", "All"], ["unreplied", "Awaiting reply"], ["replied", "Replied"], ["drafts", "Drafts to approve"]].map(([k, l]) => (
            <Link key={k} href={`/p/${client.slug}/reviews${qs({ f: k === "all" ? undefined : k })}`} className={chip(filter === k)} style={filter === k ? { background: client.color } : undefined}>{l}</Link>
          ))}
          <span className="mx-1 w-px bg-zinc-200 dark:bg-zinc-700" />
          {[0, 5, 4, 3, 2, 1].map((s) => (
            <Link key={s} href={`/p/${client.slug}/reviews${qs({ r: s || undefined })}`} className={chip(rating === s)} style={rating === s ? { background: client.color } : undefined}>{s ? `${s}★` : "Any ★"}</Link>
          ))}
        </div>
        <p className="text-xs text-zinc-500">{count.toLocaleString("en-IN")} reviews</p>
      </div>
      {reviews.length === 0 ? (
        <Empty>No reviews match this filter.</Empty>
      ) : (
        <div className="space-y-3">
          {reviews.map((r) => (
            <ReviewCard key={r.id} r={r} showLocation={!loc && locations.length > 1}>
              {r.replyStatus !== "POSTED" && (
                <ReviewActions reviewId={r.id} draft={r.draftReply} approved={!!r.clientApprovedAt} canAct={user.role === "CLIENT" && !access.staff} />
              )}
            </ReviewCard>
          ))}
        </div>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-2 text-sm">
          {page > 1 && <Link className="btn" href={`/p/${client.slug}/reviews${qs({ page: page - 1 })}`}>← Newer</Link>}
          <span className="text-zinc-500">Page {page} of {pages.toLocaleString("en-IN")}</span>
          {page < pages && <Link className="btn" href={`/p/${client.slug}/reviews${qs({ page: page + 1 })}`}>Older →</Link>}
        </div>
      )}
    </PortalShell>
  );
}

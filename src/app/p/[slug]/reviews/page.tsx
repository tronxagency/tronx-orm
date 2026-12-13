import Link from "next/link";
import { PortalShell } from "@/components/portal/portal-shell";
import { PortalReviewItem } from "@/components/portal/review-item";
import { Empty } from "@/components/ui";
import { db } from "@/lib/db";
import { requirePortal } from "@/lib/portal";
import { REVIEW_SELECT, negativeCounts, reviewWhere } from "@/lib/portal-reviews";

export const metadata = { title: "Reviews" };
const PAGE = 20;

export default async function PortalReviews({ params, searchParams }: PageProps<"/p/[slug]/reviews">) {
  const { slug } = await params;
  const sp = await searchParams;
  const access = await requirePortal(slug, "/reviews");
  const { client, user } = access;
  const locations = await db.location.findMany({ where: { clientId: client.id }, orderBy: { title: "asc" }, select: { id: true, title: true, address: true } });
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const loc = locations.some((l) => l.id === sp.loc) ? str(sp.loc) : undefined;
  const status = str(sp.f) ?? "all";
  const rating = [1, 2, 3, 4, 5].includes(Number(sp.r)) ? Number(sp.r) : 0;
  const q = str(sp.q)?.slice(0, 100) ?? "";
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const where = reviewWhere(client.id, locations.map((l) => l.id), { loc, q, rating, status });
  const [count, reviews, neg] = await Promise.all([
    db.review.count({ where }),
    db.review.findMany({ where, orderBy: { createTime: "desc" }, skip: (page - 1) * PAGE, take: PAGE, select: REVIEW_SELECT }),
    negativeCounts(client.id),
  ]);
  const qs = (o: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const all = { loc, q: q || undefined, f: status === "all" ? undefined : status, r: rating || undefined, page: undefined as number | undefined, ...o };
    for (const [k, v] of Object.entries(all)) if (v !== undefined && v !== "" && v !== 0) p.set(k, String(v));
    return p.size ? `?${p}` : "";
  };
  const pages = Math.max(1, Math.ceil(count / PAGE));
  const chip = (active: boolean) => `badge cursor-pointer px-3 py-1 ${active ? "text-white" : "bg-white text-zinc-600 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700"}`;
  const canAct = user.role === "CLIENT" && !access.staff;

  return (
    <PortalShell access={access} tab="reviews" locations={locations} loc={loc} alerts={neg.unreplied}>
      <div className="space-y-3">
        <div>
          <h2 className="text-xl font-semibold">Reviews</h2>
          <p className="text-sm text-zinc-500">Reply, edit a reply you already sent, or flag a review. Every publish goes live on your Google Business Profile.</p>
          <p className="mt-1 text-xs text-zinc-500">Already replied? Click <b>✎ Edit sent reply</b> under any review to change it on Google at any time. Every version is kept in History.</p>
        </div>
        <form className="flex gap-2" action={`/p/${client.slug}/reviews`}>
          {loc && <input type="hidden" name="loc" value={loc} />}
          {status !== "all" && <input type="hidden" name="f" value={status} />}
          {rating > 0 && <input type="hidden" name="r" value={rating} />}
          <input name="q" defaultValue={q} className="input text-sm" placeholder="Search reviews, reviewer names or replies…" maxLength={100} />
          <button className="btn text-sm">Search</button>
          {q && <Link className="btn text-sm" href={`/p/${client.slug}/reviews${qs({ q: undefined })}`}>Clear</Link>}
        </form>
        <div className="flex flex-wrap gap-1.5">
          {[["all", "All"], ["unreplied", "Unreplied"], ["replied", "Replied"], ["drafts", "Drafts"]].map(([k, l]) => (
            <Link key={k} href={`/p/${client.slug}/reviews${qs({ f: k === "all" ? undefined : k })}`} className={chip(status === k)} style={status === k ? { background: client.color } : undefined}>{l}</Link>
          ))}
          <span className="mx-1 w-px bg-zinc-200 dark:bg-zinc-700" />
          {[0, 5, 4, 3, 2, 1].map((s) => (
            <Link key={s} href={`/p/${client.slug}/reviews${qs({ r: s || undefined })}`} className={chip(rating === s)} style={rating === s ? { background: client.color } : undefined}>{s ? `${s}★` : "Any ★"}</Link>
          ))}
        </div>
        <p className="text-xs text-zinc-500">{count.toLocaleString("en-IN")} reviews{q ? ` matching “${q}”` : ""}</p>
      </div>
      {reviews.length === 0 ? (
        <Empty>No reviews match this filter.</Empty>
      ) : (
        <div className="space-y-3">{reviews.map((r) => <PortalReviewItem key={r.id} r={r} canAct={canAct} color={client.color} showLocation={!loc && locations.length > 1} />)}</div>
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

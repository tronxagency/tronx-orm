import Link from "next/link";
import { FilterBar, str } from "@/components/filter-bar";
import { DemoBadge, Empty, PageHeader, SentimentBadge, StatusBadge, Stars } from "@/components/ui";
import { ReplyComposer } from "@/components/reply-composer";
import { db } from "@/lib/db";
import { reviewWhere } from "@/lib/queries";
import { canEdit, requireUser, visibleClients } from "@/lib/session";
import { cn, fmtDate } from "@/lib/utils";

export const metadata = { title: "Review inbox" };

const PAGE = 40;

export default async function Inbox({ searchParams }: PageProps<"/inbox">) {
  const sp = await searchParams;
  const params = {
    client: str(sp.client),
    location: str(sp.location),
    range: str(sp.range) ?? "0",
    rating: str(sp.rating),
    status: str(sp.status) ?? (str(sp.review) ? undefined : "open"),
    sentiment: str(sp.sentiment),
    q: str(sp.q),
    review: str(sp.review),
    page: str(sp.page),
  };
  const user = await requireUser();
  const clients = await visibleClients(user);
  const page = Math.max(1, Number(params.page ?? 1));
  const where = {
    ...reviewWhere(user, {
      clientIds: params.client ? [params.client] : [],
      locationIds: params.location ? [params.location] : [],
      rangeDays: Number(params.range),
    }),
    ...(params.rating ? { rating: Number(params.rating) } : {}),
    ...(params.status === "open"
      ? { replyStatus: { in: ["NONE", "PENDING_APPROVAL", "FAILED"] } }
      : params.status && params.status !== "all"
        ? { replyStatus: params.status }
        : {}),
    ...(params.sentiment ? { sentiment: params.sentiment } : {}),
    ...(params.q ? { OR: [{ comment: { contains: params.q } }, { reviewerName: { contains: params.q } }] } : {}),
  };
  const [reviews, total] = await Promise.all([
    db.review.findMany({
      where,
      orderBy: { createTime: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: { location: { include: { client: true, rule: true } } },
    }),
    db.review.count({ where }),
  ]);
  const selected = params.review
    ? await db.review.findFirst({ where: { id: params.review, location: where.location }, include: { location: { include: { client: true, rule: true } } } })
    : reviews[0];
  const qs = (patch: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...patch })) if (v) u.set(k, v);
    return `/inbox?${u}`;
  };
  const editor = canEdit(user);

  return (
    <>
      <PageHeader title="Review inbox" subtitle={`${total} reviews match`} />
      <FilterBar
        clients={clients}
        params={params}
        extra={
          <>
            <div className="min-w-28">
              <label className="label">Rating</label>
              <select name="rating" defaultValue={params.rating ?? ""} className="input">
                <option value="">Any</option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n}★
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-36">
              <label className="label">Status</label>
              <select name="status" defaultValue={params.status ?? ""} className="input">
                <option value="all">Any</option>
                <option value="open">Unreplied (all)</option>
                <option value="PENDING_APPROVAL">Needs approval</option>
                <option value="POSTED">Replied</option>
                <option value="FAILED">Post failed</option>
              </select>
            </div>
            <div className="min-w-32">
              <label className="label">Sentiment</label>
              <select name="sentiment" defaultValue={params.sentiment ?? ""} className="input">
                <option value="">Any</option>
                <option value="POSITIVE">Positive</option>
                <option value="NEUTRAL">Neutral</option>
                <option value="NEGATIVE">Negative</option>
              </select>
            </div>
            <div className="min-w-40 flex-1">
              <label className="label">Search</label>
              <input name="q" defaultValue={params.q ?? ""} placeholder="Name or text…" className="input" />
            </div>
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="card p-0">
          {reviews.length ? (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {reviews.map((r) => (
                <li key={r.id}>
                  <Link
                    href={qs({ review: r.id })}
                    scroll={false}
                    className={cn("block p-4 transition hover:bg-zinc-50 dark:hover:bg-zinc-800/50", selected?.id === r.id && "bg-brand-50/60 dark:bg-brand-500/10")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{r.reviewerName}</span>
                      <Stars rating={r.rating} size={12} />
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
                      <span className="inline-block h-2 w-2 rounded-full" style={{ background: r.location.client.color }} />
                      {r.location.title} · {fmtDate(r.createTime)}
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-300">{r.comment ?? <em className="text-zinc-400">No written comment</em>}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <StatusBadge status={r.replyStatus} />
                      <SentimentBadge sentiment={r.sentiment} />
                      {r.flagStatus === "SUSPECTED" && <span className="badge bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">suspected fake</span>}
                      <DemoBadge show={r.isDemo} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-6">
              <Empty>No reviews match these filters.</Empty>
            </div>
          )}
          <div className="flex items-center justify-between p-3 text-sm">
            {page > 1 ? <Link className="btn" href={qs({ page: String(page - 1), review: undefined })}>← Prev</Link> : <span />}
            <span className="text-zinc-500">
              Page {page} of {Math.max(1, Math.ceil(total / PAGE))}
            </span>
            {page * PAGE < total ? <Link className="btn" href={qs({ page: String(page + 1), review: undefined })}>Next →</Link> : <span />}
          </div>
        </div>
        <div className="lg:sticky lg:top-4 lg:self-start">
          {selected ? (
            <div className="card space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold">{selected.reviewerName}</h2>
                  <Stars rating={selected.rating} />
                </div>
                <div className="text-xs text-zinc-500">
                  {selected.location.title} · {fmtDate(selected.createTime, true)} IST
                  {selected.reviewerReviewCount != null && ` · reviewer has ${selected.reviewerReviewCount} review${selected.reviewerReviewCount === 1 ? "" : "s"}`}
                </div>
                <p className="mt-3 whitespace-pre-line text-sm">{selected.comment ?? <em className="text-zinc-400">No written comment</em>}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <StatusBadge status={selected.replyStatus} />
                  <SentimentBadge sentiment={selected.sentiment} />
                  <DemoBadge show={selected.isDemo} />
                </div>
                {selected.flagStatus === "SUSPECTED" && (
                  <p className="mt-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                    Suspected fake (score {selected.fakeScore}): {selected.fakeReasons}. Review it in <Link href="/flags" className="underline">Suspected fakes</Link> — reporting is manual.
                  </p>
                )}
              </div>
              {selected.replyStatus === "POSTED" && selected.replyText ? (
                <div className="rounded-xl bg-zinc-50 p-3 text-sm dark:bg-zinc-800/60">
                  <div className="mb-1 text-xs font-medium text-zinc-500">Owner reply · {fmtDate(selected.replyTime, true)} IST</div>
                  <p className="whitespace-pre-line">{selected.replyText}</p>
                </div>
              ) : editor ? (
                <ReplyComposer
                  key={selected.id}
                  reviewId={selected.id}
                  initialDraft={selected.draftReply ?? ""}
                  draftSource={selected.draftSource}
                  error={selected.replyError}
                  signOff={selected.location.rule?.signOff ?? `Team ${selected.location.client.name}`}
                />
              ) : (
                <p className="text-sm text-zinc-500">Awaiting reply from the TRONX team.</p>
              )}
            </div>
          ) : (
            <Empty>Select a review</Empty>
          )}
        </div>
      </div>
    </>
  );
}

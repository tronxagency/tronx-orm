import Link from "next/link";
import { DistributionChart } from "@/components/charts";
import { MonthlyRatingChart, MonthlySentimentChart, MonthlyVolumeChart } from "@/components/portal/portal-charts";
import { PortalShell } from "@/components/portal/portal-shell";
import { Delta, Kpi, ReviewCard, fmtHours, monthLabel } from "@/components/portal/bits";
import { Empty } from "@/components/ui";
import { CATEGORY_LABELS, isCategory } from "@/lib/category";
import { requirePortal } from "@/lib/portal";
import { portalDashboard } from "@/lib/portal-data";
import { fmtDate } from "@/lib/utils";
import { db } from "@/lib/db";
import { negativeCounts } from "@/lib/portal-reviews";

export const metadata = { title: "Progress" };

export default async function PortalHome({ params, searchParams }: PageProps<"/p/[slug]">) {
  const { slug } = await params;
  const { loc } = await searchParams;
  const access = await requirePortal(slug);
  const { client } = access;
  const d = await portalDashboard(client.id, client.category, typeof loc === "string" ? loc : null);
  const locScope = d.location ? [d.location.id] : undefined;
  const [neg, urgent] = await Promise.all([
    negativeCounts(client.id, locScope),
    db.review.findMany({
      where: { location: { clientId: client.id }, ...(locScope ? { locationId: { in: locScope } } : {}), rating: { in: [1, 2] }, replyStatus: { not: "POSTED" }, flagState: { notIn: ["RESOLVED", "DISMISSED"] } },
      orderBy: { createTime: "desc" },
      take: 3,
      select: { id: true, reviewerName: true, rating: true, comment: true, createTime: true, location: { select: { title: true } } },
    }),
  ]);
  const labels = CATEGORY_LABELS[isCategory(client.category) ? client.category : "Other"];
  const color = client.color;
  const lastSync = d.locations.reduce<Date | null>((m, l) => (l.lastSyncedAt && (!m || l.lastSyncedAt > m) ? l.lastSyncedAt : m), null);
  const sentTotal = d.sentiment12m.positive + d.sentiment12m.neutral + d.sentiment12m.negative;
  const pct = (n: number) => (sentTotal ? Math.round((n / sentTotal) * 100) : 0);

  return (
    <PortalShell access={access} tab="overview" locations={d.locations} loc={d.location?.id} alerts={neg.unreplied}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">{d.location ? d.location.title : d.locations.length > 1 ? `All ${d.locations.length} locations` : "Your progress"}</h2>
          <p className="text-xs text-zinc-500">Live Google review data · last synced {fmtDate(lastSync, true)} IST</p>
        </div>
        <Link href={`/p/${client.slug}/report${d.location ? `?loc=${d.location.id}` : ""}`} className="btn text-sm">Monthly report (PDF / CSV)</Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href={`/p/${client.slug}/insights${d.location ? `?loc=${d.location.id}` : ""}`} className="card block p-4 hover:ring-1 hover:ring-zinc-300 dark:hover:ring-zinc-700">
          <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">Insights</div>
          <div className="mt-1 font-semibold">{d.top.negative[0] ? `Most criticised: ${d.top.negative.slice(0, 2).map((t) => t.theme).join(", ")}` : "Where you're lacking"}</div>
          <p className="text-xs text-zinc-500">Top 3 problems to fix, worked out from your real reviews →</p>
        </Link>
        <Link href={`/p/${client.slug}/rankings${d.location ? `?loc=${d.location.id}` : ""}`} className="card block p-4 hover:ring-1 hover:ring-zinc-300 dark:hover:ring-zinc-700">
          <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">Rankings &amp; Competitors</div>
          <div className="mt-1 font-semibold">Google Maps position, nearby competitors, AI visibility</div>
          <p className="text-xs text-zinc-500">Updated weekly →</p>
        </Link>
      </div>

      {(neg.unreplied > 0 || neg.flagged > 0) && (
        <section className="card border-rose-200 bg-rose-50/60 p-4 dark:border-rose-500/30 dark:bg-rose-500/5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-rose-700 dark:text-rose-300">
              {neg.unreplied > 0 ? `${neg.unreplied} negative review${neg.unreplied === 1 ? "" : "s"} (1–2★) waiting for a reply` : "No unreplied negative reviews"}
              {neg.flagged > 0 ? ` · ${neg.flagged} flagged` : ""}
            </h3>
            <Link href={`/p/${client.slug}/negative${d.location ? `?loc=${d.location.id}` : ""}`} className="btn text-sm">Open Negative &amp; Flagged →</Link>
          </div>
          {urgent.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {urgent.map((r) => (
                <li key={r.id} className="truncate"><span className="text-amber-500">{"★".repeat(r.rating)}</span> <b>{r.reviewerName}</b> · {fmtDate(r.createTime)}{d.locations.length > 1 ? ` · ${r.location.title}` : ""} — <span className="text-zinc-600 dark:text-zinc-400">{r.comment ?? "rating only"}</span></li>
              ))}
            </ul>
          )}
        </section>
      )}

      {d.total === 0 ? (
        <Empty>No Google reviews yet for this {labels.place}. As soon as {labels.customers} leave reviews, your progress will show here.</Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Google rating" value={<>{d.googleRating ?? d.avgRating ?? "—"}<span className="text-base text-amber-500"> ★</span></>} hint={`${(d.googleTotal ?? d.total).toLocaleString("en-IN")} reviews on Google`} />
            <Kpi label="Reviews tracked" value={d.total.toLocaleString("en-IN")} hint={`${d.mom.count} in ${monthLabel(d.mom.month).split(" ")[0]}`} />
            <Kpi label="Reply rate" value={`${d.replyRate ?? 0}%`} hint={`${d.unreplied.toLocaleString("en-IN")} awaiting a reply`} />
            <Kpi label="Avg reply time" value={fmtHours(d.avgReplyHours12m)} hint="last 12 months" />
          </div>

          <section className="card p-4">
            <h3 className="font-semibold">This month vs last month</h3>
            <p className="mb-3 text-xs text-zinc-500">{monthLabel(d.mom.month)} (so far) compared with {monthLabel(d.mom.prevMonth)}</p>
            <div className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
              <div><div className="text-zinc-500">New reviews</div><div className="text-lg font-semibold">{d.mom.count}</div><div className="text-xs"><Delta cur={d.mom.count} prev={d.mom.prevCount} /></div></div>
              <div><div className="text-zinc-500">Average rating</div><div className="text-lg font-semibold">{d.mom.avgRating ?? "—"}</div><div className="text-xs"><Delta cur={d.mom.avgRating} prev={d.mom.prevAvgRating} digits={2} /></div></div>
              <div><div className="text-zinc-500">Reply rate</div><div className="text-lg font-semibold">{d.mom.replyRate === null ? "—" : `${d.mom.replyRate}%`}</div><div className="text-xs"><Delta cur={d.mom.replyRate} prev={d.mom.prevReplyRate} unit=" pts" /></div></div>
              <div><div className="text-zinc-500">Avg reply time</div><div className="text-lg font-semibold">{fmtHours(d.mom.replyHours)}</div><div className="text-xs"><Delta cur={d.mom.replyHours} prev={d.mom.prevReplyHours} unit=" h" invert /></div></div>
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card p-4"><h3 className="mb-2 font-semibold">Rating trend</h3><MonthlyRatingChart data={d.trend} color={color} /></section>
            <section className="card p-4"><h3 className="mb-2 font-semibold">Review volume &amp; replies</h3><MonthlyVolumeChart data={d.trend} color={color} /></section>
            <section className="card p-4"><h3 className="mb-2 font-semibold">Star distribution</h3><DistributionChart data={d.distribution} /></section>
            <section className="card p-4">
              <h3 className="font-semibold">Sentiment</h3>
              <p className="mb-2 text-xs text-zinc-500">Last 12 months · {pct(d.sentiment12m.positive)}% positive · {pct(d.sentiment12m.neutral)}% neutral · {pct(d.sentiment12m.negative)}% negative</p>
              <MonthlySentimentChart data={d.trend} />
            </section>
          </div>

          <section className="card p-4">
            <h3 className="font-semibold">What {labels.customers} talk about</h3>
            <p className="mb-3 text-xs text-zinc-500">Themes for a {client.category.toLowerCase()} from the latest {Math.min(d.total, 5000).toLocaleString("en-IN")} reviews · praised = 4–5★, criticised = 1–2★</p>
            {d.themes.length === 0 ? (
              <p className="text-sm text-zinc-500">Not enough written reviews yet.</p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <h4 className="mb-2 text-sm font-medium text-emerald-600 dark:text-emerald-400">Most praised</h4>
                  <ul className="space-y-1.5">{d.top.positive.map((t) => <ThemeBar key={t.theme} label={t.theme} n={t.positive} max={d.top.positive[0]?.positive ?? 1} color="#10b981" />)}</ul>
                </div>
                <div>
                  <h4 className="mb-2 text-sm font-medium text-rose-600 dark:text-rose-400">Most criticised</h4>
                  {d.top.negative.length ? (
                    <ul className="space-y-1.5">{d.top.negative.map((t) => <ThemeBar key={t.theme} label={t.theme} n={t.negative} max={d.top.negative[0]?.negative ?? 1} color="#ef4444" />)}</ul>
                  ) : (
                    <p className="text-sm text-zinc-500">No recurring complaints. 🎉</p>
                  )}
                </div>
                <div className="md:col-span-2">
                  <h4 className="mb-2 text-sm font-medium">All themes</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs text-zinc-500"><tr><th className="py-1">Theme</th><th>Mentions</th><th>Positive</th><th>Negative</th><th>% positive</th></tr></thead>
                      <tbody>{d.themes.map((t) => <tr key={t.theme} className="border-t border-zinc-100 dark:border-zinc-800"><td className="py-1.5">{t.theme}</td><td>{t.mentions}</td><td>{t.positive}</td><td>{t.negative}</td><td>{t.positivePct}%</td></tr>)}</tbody>
                    </table>
                  </div>
                </div>
                <KeywordList title="Top words in positive reviews" words={d.keywords.positive} cls="bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300" />
                <KeywordList title="Top words in negative reviews" words={d.keywords.negative} cls="bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300" />
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Recent reviews</h3>
              <Link href={`/p/${client.slug}/reviews${d.location ? `?loc=${d.location.id}` : ""}`} className="text-sm" style={{ color }}>See all →</Link>
            </div>
            {d.recent.map((r) => <ReviewCard key={r.id} r={r} showLocation={!d.location && d.locations.length > 1} />)}
          </section>
        </>
      )}
    </PortalShell>
  );
}

function ThemeBar({ label, n, max, color }: { label: string; n: number; max: number; color: string }) {
  return (
    <li className="text-sm">
      <div className="flex justify-between"><span>{label}</span><span className="tabular-nums text-zinc-500">{n}</span></div>
      <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800"><div className="h-2 rounded-full" style={{ width: `${Math.max(4, (n / max) * 100)}%`, background: color }} /></div>
    </li>
  );
}

function KeywordList({ title, words, cls }: { title: string; words: { word: string; count: number }[]; cls: string }) {
  return (
    <div>
      <h4 className="mb-2 text-sm font-medium">{title}</h4>
      {words.length ? <div className="flex flex-wrap gap-1.5">{words.map((w) => <span key={w.word} className={`badge ${cls}`}>{w.word} · {w.count}</span>)}</div> : <p className="text-sm text-zinc-500">—</p>}
    </div>
  );
}

import Link from "next/link";
import { DistributionChart } from "@/components/charts";
import { PrintButton } from "@/components/print-button";
import { PortalShell } from "@/components/portal/portal-shell";
import { Delta, Kpi, ReviewCard, fmtHours, monthLabel } from "@/components/portal/bits";
import { requirePortal } from "@/lib/portal";
import { negativeCounts } from "@/lib/portal-reviews";
import { istMonth, lastMonths, monthStart, portalMonthReport } from "@/lib/portal-data";
import { computeInsights } from "@/lib/insights";
import { InsightsView } from "@/components/portal/insights-view";

export const metadata = { title: "Monthly report" };

export default async function PortalReport({ params, searchParams }: PageProps<"/p/[slug]/report">) {
  const { slug } = await params;
  const sp = await searchParams;
  const access = await requirePortal(slug, "/report");
  const { client } = access;
  const months = lastMonths(12).reverse();
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) && months.includes(sp.month) ? sp.month : istMonth(new Date());
  const r = await portalMonthReport(client.id, client.category, month, typeof sp.loc === "string" ? sp.loc : null);
  // Themes table: mentioned themes only, most mentioned first. "Most praised" only lists themes actually praised.
  const themes = r.themes.filter((t) => t.mentions > 0).sort((a, b) => b.mentions - a.mentions || b.positive - a.positive);
  const mostPraised = r.top.positive.filter((t) => t.positive > 0 && t.mentions > 0);
  const locQ = r.location ? `&loc=${r.location.id}` : "";
  // Insights as of the end of the report month (or now, for the current month).
  const [yy, mm] = month.split("-").map(Number);
  const monthEnd = monthStart(new Date(Date.UTC(yy, mm, 1)).toISOString().slice(0, 7));
  const ins = await computeInsights(client.id, client.category, r.location?.id ?? null, monthEnd < new Date() ? monthEnd : new Date());
  const lowRated = r.reviews.filter((x) => x.rating <= 3).slice(0, 10);

  return (
    <PortalShell access={access} tab="report" locations={r.locations} loc={r.location?.id} alerts={(await negativeCounts(client.id)).unreplied}>
      <div className="no-print flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5">
          {months.slice(0, 6).map((m) => (
            <Link key={m} href={`/p/${client.slug}/report?month=${m}${locQ}`} className={`badge px-3 py-1 ${m === month ? "text-white" : "bg-white ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700"}`} style={m === month ? { background: client.color } : undefined}>
              {monthLabel(m)}
            </Link>
          ))}
        </div>
        <div className="ml-auto flex gap-2">
          <a className="btn text-sm" href={`/p/${client.slug}/report/csv?month=${month}${locQ}`}>Download CSV</a>
          <PrintButton />
        </div>
      </div>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">{client.name} · {monthLabel(month)}</h2>
          <p className="text-sm text-zinc-500">{r.location ? r.location.title : r.locations.length > 1 ? `All ${r.locations.length} locations` : r.locations[0]?.title} · Google reviews report by TRONX · use “Print / Save as PDF” for a PDF copy</p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="New reviews" value={r.cur.count} hint={<Delta cur={r.cur.count} prev={r.prev.count} />} />
          <Kpi label="Average rating" value={r.cur.avgRating ?? "—"} hint={<Delta cur={r.cur.avgRating} prev={r.prev.avgRating} digits={2} />} />
          <Kpi label="Reply rate" value={r.cur.replyRate === null ? "—" : `${r.cur.replyRate}%`} hint={<Delta cur={r.cur.replyRate} prev={r.prev.replyRate} unit=" pts" />} />
          <Kpi label="Avg reply time" value={fmtHours(r.cur.replyHours)} hint={<Delta cur={r.cur.replyHours} prev={r.prev.replyHours} unit=" h" invert />} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="card p-4">
            <h3 className="mb-2 font-semibold">Star distribution</h3>
            <DistributionChart data={r.distribution} />
            <p className="text-xs text-zinc-500">Sentiment: {r.cur.positive} positive · {r.cur.neutral} neutral · {r.cur.negative} negative</p>
          </section>
          <section className="card p-4">
            <h3 className="mb-2 font-semibold">Themes this month</h3>
            {themes.length === 0 ? (
              <p className="text-sm text-zinc-500">Not enough written reviews this month.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-zinc-500"><tr><th className="py-1">Theme</th><th>Mentions</th><th>Praised</th><th>Criticised</th></tr></thead>
                <tbody>{themes.map((t) => <tr key={t.theme} className="border-t border-zinc-100 dark:border-zinc-800"><td className="py-1.5">{t.theme}</td><td>{t.mentions}</td><td className="text-emerald-600">{t.positive}</td><td className="text-rose-600">{t.negative}</td></tr>)}</tbody>
              </table>
            )}
            {mostPraised.length > 0 && <p className="mt-3 text-sm">👍 Most praised: <b>{mostPraised.map((t) => t.theme).join(", ")}</b></p>}
            {r.top.negative[0] && <p className="text-sm">⚠️ Needs attention: <b>{r.top.negative.map((t) => t.theme).join(", ")}</b></p>}
          </section>
        </div>
        <section className="space-y-2">
          <h3 className="font-semibold">Where you&apos;re lacking (90 days to {monthLabel(month)})</h3>
          <InsightsView ins={ins} color={client.color} compact />
        </section>
        <section className="space-y-3">
          <h3 className="font-semibold">Reviews of 3★ and below ({r.reviews.filter((x) => x.rating <= 3).length})</h3>
          {lowRated.length ? lowRated.map((x) => <ReviewCard key={x.id} r={x} showLocation={!r.location && r.locations.length > 1} />) : <p className="text-sm text-zinc-500">None this month. 🎉</p>}
        </section>
      </section>
    </PortalShell>
  );
}

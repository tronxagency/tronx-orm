import type { clientReport } from "@/lib/report";
import { fmtDate } from "@/lib/utils";
import { DemoBadge, KpiCard, Logo, Stars } from "./ui";
import { DistributionChart, RatingTrendChart } from "./charts";

export function ReportView({ data, periodLabel }: { data: Awaited<ReturnType<typeof clientReport>>; periodLabel: string }) {
  const { client, analytics: a, reviews } = data;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
        <div>
          <div className="text-xs uppercase tracking-wide text-zinc-500">Reputation report</div>
          <h1 className="text-2xl font-semibold">{client.name}</h1>
          <div className="flex items-center gap-2 text-sm text-zinc-500">
            {periodLabel} <DemoBadge show={client.isDemo} />
          </div>
        </div>
        <Logo />
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <KpiCard label="Average rating" value={a.avgRating ? a.avgRating.toFixed(2) : "—"} hint={`${a.total} reviews`} />
        <KpiCard label="New reviews" value={a.total} />
        <KpiCard label="Response rate" value={`${a.responseRate}%`} />
        <KpiCard label="Avg response time" value={a.avgResponseHours === null ? "—" : `${a.avgResponseHours}h`} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <h3 className="mb-2 text-sm font-semibold">Rating trend</h3>
          <RatingTrendChart data={a.trend} />
        </div>
        <div className="card">
          <h3 className="mb-2 text-sm font-semibold">Rating distribution</h3>
          <DistributionChart data={a.distribution} />
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <h3 className="mb-2 text-sm font-semibold">What guests talk about</h3>
          <div className="flex flex-wrap gap-2">
            {a.keywords.slice(0, 20).map((k) => (
              <span key={k.word} className="badge bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                {k.word} · {k.count}
              </span>
            ))}
          </div>
          <p className="mt-3 text-sm text-zinc-500">
            Sentiment: {a.positivePct}% positive, {a.negativePct}% negative.
          </p>
        </div>
        <div className="card">
          <h3 className="mb-2 text-sm font-semibold">Locations</h3>
          <table className="table">
            <thead>
              <tr>
                <th>Location</th>
                <th>Avg</th>
                <th>Reviews</th>
                <th>Replied</th>
              </tr>
            </thead>
            <tbody>
              {a.locations.map((l) => (
                <tr key={l.locationId}>
                  <td>{l.title}</td>
                  <td>{l.avgRating.toFixed(2)}</td>
                  <td>{l.count}</td>
                  <td>{l.responseRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <h3 className="mb-2 text-sm font-semibold">Latest reviews</h3>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {reviews.slice(0, 12).map((r) => (
            <li key={r.id} className="py-2 text-sm">
              <div className="flex justify-between">
                <span className="font-medium">{r.reviewerName}</span>
                <Stars rating={r.rating} size={12} />
              </div>
              <div className="text-xs text-zinc-500">
                {r.location.title} · {fmtDate(r.createTime)}
              </div>
              {r.comment && <p className="mt-1 text-zinc-600 dark:text-zinc-300">{r.comment}</p>}
              {r.replyText && <p className="mt-1 border-l-2 border-brand-300 pl-2 text-xs text-zinc-500">{r.replyText}</p>}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-center text-xs text-zinc-400">Prepared by TRONX · TronX Ai Smart Consultancy, Hyderabad</p>
    </div>
  );
}

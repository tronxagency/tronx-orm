import Link from "next/link";
import type { Analytics } from "@/lib/analytics";
import { KPI_METRICS, WIDGET_CATALOG, type Widget } from "@/lib/widgets";
import { DistributionChart, RatingTrendChart, SentimentChart, VolumeChart } from "./charts";
import { Empty, KpiCard, Stars } from "./ui";
import { fmtDate } from "@/lib/utils";

export interface UnrepliedItem {
  id: string;
  reviewerName: string;
  rating: number;
  comment: string | null;
  createTime: Date;
  location: { title: string };
}

export interface RecentItem extends UnrepliedItem {
  replyStatus: string;
}

export function kpiValue(a: Analytics, metric: Widget["metric"]) {
  switch (metric) {
    case "avgRating":
      return { value: a.avgRating ? a.avgRating.toFixed(2) : "—", hint: `${a.total} reviews` };
    case "total":
      return { value: a.total, hint: "reviews in range" };
    case "responseRate":
      return { value: `${a.responseRate}%`, hint: `${a.total - a.unreplied} of ${a.total} replied` };
    case "avgResponseHours":
      return { value: a.avgResponseHours === null ? "—" : `${a.avgResponseHours}h`, hint: "review → reply" };
    case "unreplied":
      return { value: a.unreplied, hint: `${a.pendingApproval} awaiting approval` };
    case "pendingApproval":
      return { value: a.pendingApproval, hint: "drafts ready to approve" };
    case "suspected":
      return { value: a.suspected, hint: "flagged for manual report" };
    case "positivePct":
      return { value: `${a.positivePct}%`, hint: `${a.negativePct}% negative` };
    default:
      return { value: "—" };
  }
}

export function widgetTitle(w: Widget) {
  if (w.title) return w.title;
  if (w.type === "kpi") return KPI_METRICS.find((m) => m.metric === w.metric)?.label ?? "KPI";
  return WIDGET_CATALOG.find((c) => c.type === w.type)?.label ?? w.type;
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card h-full">
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {children}
    </div>
  );
}

export function WidgetView({ widget, a, unreplied, recent = [], readOnly }: { widget: Widget; a: Analytics; unreplied: UnrepliedItem[]; recent?: RecentItem[]; readOnly?: boolean }) {
  const title = widgetTitle(widget);
  switch (widget.type) {
    case "kpi": {
      const k = kpiValue(a, widget.metric);
      return <KpiCard label={title} value={k.value} hint={k.hint} />;
    }
    case "rating_trend":
      return <Panel title={title}>{a.trend.length ? <RatingTrendChart data={a.trend} /> : <Empty>No reviews in range</Empty>}</Panel>;
    case "volume_chart":
      return <Panel title={title}>{a.trend.length ? <VolumeChart data={a.trend} /> : <Empty>No reviews in range</Empty>}</Panel>;
    case "sentiment_trend":
      return <Panel title={title}>{a.trend.length ? <SentimentChart data={a.trend} /> : <Empty>No reviews in range</Empty>}</Panel>;
    case "distribution":
      return (
        <Panel title={title}>
          <DistributionChart data={a.distribution} />
        </Panel>
      );
    case "keyword_cloud": {
      const max = Math.max(1, ...a.keywords.map((k) => k.count));
      return (
        <Panel title={title}>
          {a.keywords.length ? (
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {a.keywords.map((k) => (
                <span key={k.word} className="text-brand-700 dark:text-brand-300" style={{ fontSize: `${0.75 + (k.count / max) * 0.9}rem`, opacity: 0.55 + (k.count / max) * 0.45 }}>
                  {k.word}
                </span>
              ))}
            </div>
          ) : (
            <Empty>No comments yet</Empty>
          )}
        </Panel>
      );
    }
    case "client_leaderboard":
      return (
        <Panel title={title}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Avg</th>
                  <th>Reviews</th>
                  <th>Response</th>
                  <th>Unreplied</th>
                </tr>
              </thead>
              <tbody>
                {a.leaderboard.map((c) => (
                  <tr key={c.clientId}>
                    <td>
                      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                      {readOnly ? c.name : <Link href={`/clients/${c.clientId}`} className="hover:underline">{c.name}</Link>}
                    </td>
                    <td className="tabular-nums">{c.avgRating.toFixed(2)}</td>
                    <td className="tabular-nums">{c.count}</td>
                    <td className="tabular-nums">{c.responseRate}%</td>
                    <td className="tabular-nums">{c.unreplied}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      );
    case "location_table":
      return (
        <Panel title={title}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Location</th>
                  <th>Avg</th>
                  <th>Reviews</th>
                  <th>Response</th>
                  <th>Unreplied</th>
                </tr>
              </thead>
              <tbody>
                {a.locations.map((l) => (
                  <tr key={l.locationId}>
                    <td>{l.title}</td>
                    <td className="tabular-nums">{l.avgRating.toFixed(2)}</td>
                    <td className="tabular-nums">{l.count}</td>
                    <td className="tabular-nums">{l.responseRate}%</td>
                    <td className="tabular-nums">{l.unreplied}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      );
    case "recent_reviews":
      return (
        <Panel title={title}>
          {recent.length ? (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {recent.slice(0, 8).map((r) => (
                <li key={r.id} className="py-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{r.reviewerName}</span>
                    <Stars rating={r.rating} size={12} />
                  </div>
                  <div className="text-xs text-zinc-500">
                    {r.location.title} · {fmtDate(r.createTime)} · {r.replyStatus === "POSTED" ? "replied" : "awaiting reply"}
                  </div>
                  {r.comment && <p className="mt-1 line-clamp-2 text-zinc-600 dark:text-zinc-300">{r.comment}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No reviews in range</Empty>
          )}
        </Panel>
      );
    case "unreplied_list":
      return (
        <Panel title={title}>
          {unreplied.length ? (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {unreplied.slice(0, 8).map((r) => (
                <li key={r.id} className="py-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{r.reviewerName}</span>
                    <Stars rating={r.rating} size={12} />
                  </div>
                  <div className="text-xs text-zinc-500">
                    {r.location.title} · {fmtDate(r.createTime)}
                  </div>
                  {r.comment && <p className="mt-1 line-clamp-2 text-zinc-600 dark:text-zinc-300">{r.comment}</p>}
                  {!readOnly && (
                    <Link href={`/inbox?review=${r.id}`} className="text-xs font-medium text-brand-600 hover:underline">
                      Reply →
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>All caught up</Empty>
          )}
        </Panel>
      );
  }
}

export function WidgetGrid({ widgets, a, unreplied, recent, readOnly }: { widgets: Widget[]; a: Analytics; unreplied: UnrepliedItem[]; recent?: RecentItem[]; readOnly?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {widgets.map((w) => (
        <div key={w.id} className={w.type === "kpi" ? "col-span-1" : "col-span-2"}>
          <WidgetView widget={w} a={a} unreplied={unreplied} recent={recent} readOnly={readOnly} />
        </div>
      ))}
    </div>
  );
}

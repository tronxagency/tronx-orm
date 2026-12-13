import type { Insights } from "@/lib/insights";

const trendIcon = { up: "▲ rising", down: "▼ easing", flat: "steady" } as const;
const trendCls = { up: "text-rose-600 dark:text-rose-400", down: "text-emerald-600 dark:text-emerald-400", flat: "text-zinc-500" } as const;

function Bar({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="h-2 w-full rounded-full bg-zinc-100 dark:bg-zinc-800">
      <div className="h-2 rounded-full" style={{ width: `${Math.min(100, Math.max(2, pct))}%`, background: color }} />
    </div>
  );
}

/** "Where you're lacking" — used on the Insights tab and inside the monthly report. */
export function InsightsView({ ins, color, compact = false }: { ins: Insights; color: string; compact?: boolean }) {
  const t = ins.totals;
  if (t.negativeWithText < 3) {
    return (
      <section className="card p-4">
        <h3 className="font-semibold">Where you&apos;re lacking</h3>
        <p className="mt-1 text-sm text-zinc-500">
          Only {t.negativeWithText} written 1–2★ review{t.negativeWithText === 1 ? "" : "s"} in the last 90 days ({t.reviews.toLocaleString("en-IN")} reviews in total), which is not enough to find patterns. That&apos;s a good sign. Insights appear automatically as reviews come in.
        </p>
      </section>
    );
  }
  const maxTheme = Math.max(...ins.themes.map((x) => x.count), 1);
  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-4">
        <div>
          <h3 className="font-semibold">Top 3 problems to fix</h3>
          <p className="text-xs text-zinc-500">From {t.negativeWithText} written 1–2★ reviews in the last 90 days ({t.negRate}% of {t.reviews.toLocaleString("en-IN")} reviews were 1–2★).</p>
        </div>
        <ol className="space-y-3">
          {ins.top3.map((p, i) => (
            <li key={p.theme} className="flex gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: color }}>{i + 1}</span>
              <div className="min-w-0 text-sm">
                <p className="font-medium">{p.summary}</p>
                <p className="mt-0.5 text-zinc-600 dark:text-zinc-400"><span className="font-medium text-zinc-800 dark:text-zinc-200">What to do:</span> {p.action}</p>
                {p.example && !compact && <p className="mt-1 border-l-2 border-zinc-200 pl-2 text-xs italic text-zinc-500 dark:border-zinc-700">“{p.example}”</p>}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <h3 className="mb-2 font-semibold">What negative reviews are about</h3>
          <ul className="space-y-2.5">
            {ins.themes.slice(0, compact ? 6 : 10).map((x) => (
              <li key={x.theme} className="text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{x.theme}</span>
                  <span className="text-xs tabular-nums text-zinc-500">{x.count} reviews · {x.share}% · <span className={trendCls[x.trend]}>{trendIcon[x.trend]}</span></span>
                </div>
                <Bar pct={(x.count / maxTheme) * 100} color={color} />
                {!compact && x.examples[0] && <p className="mt-1 truncate text-xs italic text-zinc-500" title={x.examples[0]}>“{x.examples[0]}”</p>}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-zinc-400">A review can mention several themes. Trend compares the last 30 days with the 30 days before.</p>
        </section>

        <section className="card space-y-4 p-4">
          <div>
            <h3 className="font-semibold">This month vs last month</h3>
            {ins.improved.length === 0 && ins.worse.length === 0 ? (
              <p className="mt-1 text-sm text-zinc-500">No meaningful change yet this month.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {ins.improved.map((x) => <li key={x} className="text-emerald-700 dark:text-emerald-400">✓ {x}</li>)}
                {ins.worse.map((x) => <li key={x} className="text-rose-700 dark:text-rose-400">! {x}</li>)}
              </ul>
            )}
          </div>
          <div>
            <h3 className="font-semibold">When negative reviews are posted</h3>
            <p className="text-[11px] text-zinc-400">Share of reviews that were 1–2★, by day and time posted (IST). Average: {t.negRate}%.</p>
            <div className="mt-2 grid grid-cols-7 gap-1 text-center text-[11px]">
              {ins.dow.map((d) => (
                <div key={d.day} className={`rounded p-1 ${ins.worstDay?.day === d.day ? "bg-rose-50 font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" : "bg-zinc-50 dark:bg-zinc-800/60"}`} title={`${d.negative} of ${d.reviews} reviews`}>
                  <div>{d.day.slice(0, 3)}</div>
                  <div className="tabular-nums">{d.rate}%</div>
                </div>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1 text-[11px] sm:grid-cols-4">
              {ins.bands.map((b) => (
                <div key={b.band} className={`rounded p-1.5 ${ins.worstBand?.band === b.band ? "bg-rose-50 font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" : "bg-zinc-50 dark:bg-zinc-800/60"}`} title={`${b.negative} of ${b.reviews} reviews`}>
                  {b.band}: <span className="tabular-nums">{b.rate}%</span>
                </div>
              ))}
            </div>
            {(ins.worstDay || ins.worstBand) && (
              <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
                Most negative{ins.worstDay ? <> on <b>{ins.worstDay.day}s</b> ({ins.worstDay.rate}%)</> : null}{ins.worstDay && ins.worstBand ? " and" : ""}{ins.worstBand ? <> in the <b>{ins.worstBand.band.split(" (")[0].toLowerCase()}</b> ({ins.worstBand.rate}%)</> : null}. Check staffing and processes at those times.
              </p>
            )}
          </div>
        </section>
      </div>

      {ins.byLocation.length > 1 && (
        <section className="card overflow-x-auto p-4">
          <h3 className="mb-2 font-semibold">Which locations drive negative reviews</h3>
          <table className="w-full min-w-[480px] text-sm">
            <thead className="text-left text-xs text-zinc-500"><tr><th className="py-1">Location</th><th>Reviews (90d)</th><th>1–2★</th><th>1–2★ share</th><th>Unreplied 1–2★</th></tr></thead>
            <tbody>
              {ins.byLocation.slice(0, compact ? 8 : 50).map((l) => (
                <tr key={l.id} className="border-t border-zinc-100 dark:border-zinc-800">
                  <td className="py-1.5 pr-2">{l.title}</td>
                  <td className="tabular-nums">{l.reviews}</td>
                  <td className="tabular-nums">{l.negative}</td>
                  <td className={`tabular-nums ${l.rate > t.negRate + 3 ? "font-semibold text-rose-600" : ""}`}>{l.rate}%</td>
                  <td className={`tabular-nums ${l.unreplied ? "text-amber-600" : ""}`}>{l.unreplied}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

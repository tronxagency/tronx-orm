import { Stars } from "@/components/ui";
import { fmtDate } from "@/lib/utils";

export const fmtHours = (h: number | null) => (h === null ? "—" : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`);
export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

export function Delta({ cur, prev, unit = "", invert = false, digits = 0 }: { cur: number | null; prev: number | null; unit?: string; invert?: boolean; digits?: number }) {
  if (cur === null || prev === null) return <span className="text-zinc-400">no comparison</span>;
  const d = Number((cur - prev).toFixed(digits));
  if (d === 0) return <span className="text-zinc-500">same as last month</span>;
  const good = invert ? d < 0 : d > 0;
  return (
    <span className={good ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
      {d > 0 ? "▲" : "▼"} {Math.abs(d).toFixed(digits)}
      {unit} vs last month
    </span>
  );
}

export function Kpi({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="card p-4">
      <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums sm:text-3xl">{value}</div>
      {hint && <div className="mt-1 text-xs text-zinc-500">{hint}</div>}
    </div>
  );
}

export function ReviewCard({
  r,
  showLocation,
  children,
}: {
  r: { reviewerName: string; rating: number; comment: string | null; createTime: Date; replyText: string | null; replyTime: Date | null; replyStatus: string; location: { title: string } };
  showLocation?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <article className="card space-y-2 p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">{r.reviewerName}</span>
        <Stars rating={r.rating} />
        <span className="text-xs text-zinc-500">{fmtDate(r.createTime)}</span>
        {showLocation && <span className="text-xs text-zinc-400">· {r.location.title}</span>}
        <span className={`badge ml-auto ${r.replyStatus === "POSTED" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"}`}>
          {r.replyStatus === "POSTED" ? "Replied" : "Awaiting reply"}
        </span>
      </div>
      {r.comment ? <p className="whitespace-pre-wrap text-sm text-zinc-700 dark:text-zinc-300">{r.comment}</p> : <p className="text-sm italic text-zinc-400">Rating only, no text.</p>}
      {r.replyText && (
        <div className="rounded-lg bg-zinc-100 p-3 text-sm dark:bg-zinc-800/70">
          <p className="mb-1 text-xs font-medium text-zinc-500">Reply from the owner · {fmtDate(r.replyTime)}</p>
          <p className="whitespace-pre-wrap">{r.replyText}</p>
        </div>
      )}
      {children}
    </article>
  );
}

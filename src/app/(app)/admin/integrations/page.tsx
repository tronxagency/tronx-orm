import Link from "next/link";
import { RunWeeklyButton } from "@/components/admin/run-weekly-button";
import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { PLACES_CONFIGURED } from "@/lib/places";
import { aiProviderName } from "@/lib/ai-visibility";
import { AI_CONFIGURED } from "@/lib/env";
import { fmtDate } from "@/lib/utils";
import { requireAdminPage } from "../guard";

export const metadata = { title: "Rankings & AI integrations" };
export const maxDuration = 300;

function Status({ ok, label }: { ok: boolean; label: string }) {
  return <span className={`badge ${ok ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{label}</span>;
}

export default async function AdminIntegrations() {
  await requireAdminPage();
  const nowMs = new Date().getTime();
  const places = PLACES_CONFIGURED();
  const ai = aiProviderName();
  const [conns, runs, ranks, comps, aiChecks, policy, recommended, autoFlagged] = await Promise.all([
    db.googleConnection.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, googleEmail: true, status: true, lastError: true, createdAt: true, lastSyncedAt: true, _count: { select: { locations: true } } } }),
    db.jobRun.findMany({ where: { kind: "weekly" }, orderBy: { startedAt: "desc" }, take: 8 }),
    db.rankCheck.count(),
    db.competitorSnapshot.count(),
    db.aiVisibilityCheck.count(),
    db.review.count({ where: { rating: { lte: 2 }, policyCheckedAt: { not: null } } }),
    db.review.count({ where: { policyVerdict: "RECOMMEND_REPORT" } }),
    db.review.count({ where: { flaggedBy: "automation" } }),
  ]);
  return (
    <>
      <PageHeader title="Rankings & AI integrations" subtitle="Weekly local rankings, competitors, AI-search visibility and 1★ policy checks. Real data only: nothing is shown to clients until real checks have run." actions={<><Link className="btn" href="/admin">Admin</Link><RunWeeklyButton /></>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card space-y-2 p-4 text-sm">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Google Places API</h2><Status ok={places} label={places ? "Connected" : "Not connected"} /></div>
          <p className="text-zinc-500">Maps ranks for 3–5 keywords and the top 5 nearby competitors per location, weekly.</p>
          {!places && (
            <ol className="list-decimal space-y-1 pl-5 text-xs text-zinc-600 dark:text-zinc-400">
              <li>Google Cloud console → project <b>tronx-reservations</b> (346195004890) → APIs &amp; Services → Library → enable <b>Places API (New)</b>.</li>
              <li>Billing must be active on the project (usage stays inside Google&apos;s free monthly caps).</li>
              <li>Credentials → Create API key → restrict it to <b>Places API (New)</b>.</li>
              <li>Vercel project tronx-orm → Settings → Environment Variables → add <code>GOOGLE_PLACES_API_KEY</code> (Production), then redeploy.</li>
            </ol>
          )}
          <p className="text-xs text-zinc-500">{ranks.toLocaleString("en-IN")} rank checks · {comps.toLocaleString("en-IN")} competitor snapshots stored</p>
        </section>
        <section className="card space-y-2 p-4 text-sm">
          <div className="flex items-center justify-between"><h2 className="font-semibold">AI provider</h2><Status ok={!!ai} label={ai ?? "Connect AI provider"} /></div>
          <p className="text-zinc-500">Weekly “best &lt;category&gt; in &lt;area&gt;” checks: is the business mentioned, and at what position? Also used for AI-written replies.</p>
          {!ai && (
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Not connected, so no AI numbers are shown anywhere. To connect: add a card to Vercel AI Gateway (team tronx2 → AI Gateway) and set <code>AI_GATEWAY_API_KEY</code>, or set <code>OPENAI_API_KEY</code>, in Vercel env. Replies currently use the built-in human-style composer.
            </p>
          )}
          <p className="text-xs text-zinc-500">{aiChecks.toLocaleString("en-IN")} AI checks stored · AI replies: {AI_CONFIGURED ? "on" : "off (composer)"}</p>
        </section>
        <section className="card space-y-2 p-4 text-sm">
          <div className="flex items-center justify-between"><h2 className="font-semibold">1★ policy auto-check</h2><Status ok label="Active" /></div>
          <p className="text-zinc-500">New 1★ reviews are auto-flagged; clear policy violations are marked “Recommended to report”. Nothing is reported automatically.</p>
          <p className="text-xs text-zinc-500">{policy.toLocaleString("en-IN")} 1–2★ reviews checked · {recommended} recommended to report · {autoFlagged} auto-flagged · <Link className="text-brand-600 hover:underline" href="/admin/flagged?view=recommended">Review queue →</Link></p>
        </section>
      </div>
      <section className="card mt-4 space-y-2 p-4 text-sm">
        <h2 className="font-semibold">Google connection health (sync + auto-reply)</h2>
        {conns.map((c) => {
          const worst = new Date(c.createdAt.getTime() + 7 * 86_400_000);
          const hoursLeft = Math.round((worst.getTime() - nowMs) / 3_600_000);
          return (
            <div key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Status ok={c.status === "ACTIVE"} label={c.status} />
              <span className="font-medium">{c.googleEmail}</span>
              <span className="text-zinc-500">{c._count.locations} locations · connected {fmtDate(c.createdAt, true)} IST · last sync {fmtDate(c.lastSyncedAt, true)} IST</span>
              <span className={hoursLeft < 48 ? "text-amber-700" : "text-zinc-500"}>If the Google consent screen is in Testing mode, the token stops working on {fmtDate(worst, true)} IST ({hoursLeft > 0 ? `in ${hoursLeft} h` : "now"}); reconnect then, or publish the app to stop the 7-day expiry.</span>
              {c.lastError && <span className="text-rose-700">{c.lastError.slice(0, 160)}</span>}
            </div>
          );
        })}
        <p className="text-xs text-zinc-500">If the token expires, sync and auto-reply stop (nothing is posted); the connection shows ERROR here until reconnected.</p>
      </section>
      <section className="card mt-4 overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Started (IST)</th><th>Status</th><th>Details</th></tr></thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}><td className="whitespace-nowrap">{fmtDate(r.startedAt, true)}</td><td>{r.status}</td><td className="max-w-xl truncate text-xs" title={r.message ?? ""}>{r.message ?? "—"}</td></tr>
            ))}
            {!runs.length && <tr><td colSpan={3} className="text-center text-sm text-zinc-500">No runs yet. The cron runs daily at 06:00 IST and refreshes each location about once a week.</td></tr>}
          </tbody>
        </table>
      </section>
    </>
  );
}

import { AutomationForm } from "@/components/portal/automation-form";
import { PortalShell } from "@/components/portal/portal-shell";
import { PortalReviewItem } from "@/components/portal/review-item";
import { db } from "@/lib/db";
import { requirePortal } from "@/lib/portal";
import { settingsFromRule } from "@/lib/portal-ops";
import { REVIEW_SELECT, negativeCounts } from "@/lib/portal-reviews";
import { fmtDate } from "@/lib/utils";

export const metadata = { title: "Automation" };

export default async function PortalAutomation({ params, searchParams }: PageProps<"/p/[slug]/automation">) {
  const { slug } = await params;
  const sp = await searchParams;
  const access = await requirePortal(slug, "/automation");
  const { client, user } = access;
  const locations = await db.location.findMany({ where: { clientId: client.id }, orderBy: { title: "asc" }, include: { rule: true } });
  const multi = locations.length > 1;
  const selected = typeof sp.loc === "string" && locations.some((l) => l.id === sp.loc) ? sp.loc : multi ? "all" : (locations[0]?.id ?? "all");
  const ruleSource = locations.find((l) => l.id === selected) ?? locations[0];
  const initial = settingsFromRule(ruleSource?.rule ?? null, client.name);
  const onCount = locations.filter((l) => l.rule?.autoReply).length;
  const mixed = selected === "all" && multi && new Set(locations.map((l) => JSON.stringify(settingsFromRule(l.rule, client.name)))).size > 1;
  const lastSync = locations.reduce<Date | null>((m, l) => (l.lastSyncedAt && (!m || l.lastSyncedAt > m) ? l.lastSyncedAt : m), null);
  const [drafts, draftCount, activity, neg] = await Promise.all([
    db.review.findMany({ where: { location: { clientId: client.id }, draftReply: { not: null } }, orderBy: { createTime: "desc" }, take: 15, select: REVIEW_SELECT }),
    db.review.count({ where: { location: { clientId: client.id }, draftReply: { not: null } } }),
    db.activity.findMany({ where: { clientId: client.id, OR: [{ type: { startsWith: "AUTOMATION" } }, { type: { startsWith: "REPLY" } }, { type: { startsWith: "FLAG" } }, { type: { startsWith: "CLIENT_" } }] }, orderBy: { createdAt: "desc" }, take: 15 }),
    negativeCounts(client.id),
  ]);
  const canAct = user.role === "CLIENT" && !access.staff;

  return (
    <PortalShell access={access} tab="automation" alerts={neg.unreplied}>
      <div>
        <h2 className="text-xl font-semibold">Google review automation</h2>
        <p className="text-sm text-zinc-500">Choose how new Google reviews are answered. Auto-reply stays OFF until you switch it on; 1–2★ reviews are never auto-published.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-3"><div className="text-[11px] uppercase tracking-wide text-zinc-500">Auto-reply</div><div className="text-lg font-semibold">{client.automationPaused ? "Paused by TronX" : onCount ? `ON · ${onCount}/${locations.length}` : "OFF"}</div></div>
        <div className="card p-3"><div className="text-[11px] uppercase tracking-wide text-zinc-500">Last sync</div><div className="text-sm font-semibold">{fmtDate(lastSync, true)} IST</div></div>
        <div className="card p-3"><div className="text-[11px] uppercase tracking-wide text-zinc-500">Drafts waiting</div><div className="text-lg font-semibold">{draftCount}</div></div>
        <div className="card p-3"><div className="text-[11px] uppercase tracking-wide text-zinc-500">Unreplied 1–2★</div><div className="text-lg font-semibold">{neg.unreplied}</div></div>
      </div>
      {onCount > 0 && !client.automationPaused && (() => {
        const cut = locations.reduce<Date | null>((m, l) => (l.rule?.autoReply && l.rule.enabledAt && (!m || l.rule.enabledAt > m) ? l.rule.enabledAt : m), null);
        return cut ? <p className="text-xs text-zinc-500">Automatic replies only cover reviews posted after {fmtDate(cut, true)} IST. Older reviews are never replied to automatically, and a review that already has a reply on Google is never replied to again.</p> : null;
      })()}
      {mixed && <p className="text-xs text-amber-700 dark:text-amber-300">Locations currently have different settings; the form shows {ruleSource?.title}. Saving with “All locations” applies these settings to every location.</p>}
      <AutomationForm key={selected} initial={initial} locations={locations.map((l) => ({ id: l.id, title: l.title }))} locationId={selected} paused={client.automationPaused ? (client.automationPausedReason ?? "1") : null} canAct={canAct} color={client.color} />

      <section className="space-y-3">
        <h3 className="font-semibold">Pending drafts ({draftCount})</h3>
        <p className="text-xs text-zinc-500">Approve to publish on Google, edit first, or reject.</p>
        {drafts.length ? drafts.map((r) => <PortalReviewItem key={r.id} r={r} canAct={canAct} color={client.color} showLocation={multi} />) : <p className="text-sm text-zinc-500">No drafts waiting.</p>}
      </section>

      <section className="card p-4">
        <h3 className="mb-2 font-semibold">Recent activity</h3>
        {activity.length ? (
          <ul className="space-y-1.5 text-sm">
            {activity.map((a) => <li key={a.id} className="flex flex-wrap gap-x-2"><span className="text-xs text-zinc-500">{fmtDate(a.createdAt, true)} IST</span><span>{a.message}</span></li>)}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">No automation, reply or flag activity yet.</p>
        )}
      </section>
    </PortalShell>
  );
}

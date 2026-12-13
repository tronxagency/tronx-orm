import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/utils";
import { pauseAutomationAction, resumeAutomationAction, turnOffAutomationAction } from "../../../admin-portal-actions";
import { requireAdminPage } from "../guard";

export const metadata = { title: "Automation overview" };

export default async function AdminAutomation({ searchParams }: PageProps<"/admin/automation">) {
  const sp = await searchParams;
  const user = await requireAdminPage();
  const onlyOn = sp.show !== "all";
  const clients = await db.client.findMany({
    where: { agencyId: user.agencyId, status: { not: "MERGED" } },
    orderBy: { name: "asc" },
    include: { locations: { select: { id: true, rule: { select: { autoReply: true, mode: true, autoPostRatings: true, updatedBy: true, updatedAt: true } } } } },
  });
  const drafts = await db.review.groupBy({ by: ["locationId"], where: { draftReply: { not: null }, location: { client: { agencyId: user.agencyId } } }, _count: { _all: true } });
  const draftsByLoc = new Map(drafts.map((d) => [d.locationId, d._count._all]));
  const rows = clients.map((c) => {
    const on = c.locations.filter((l) => l.rule?.autoReply);
    const autoPub = on.filter((l) => l.rule?.mode === "auto" && l.rule.autoPostRatings);
    const last = c.locations.map((l) => l.rule).filter(Boolean).sort((a, b) => b!.updatedAt.getTime() - a!.updatedAt.getTime())[0];
    return { c, on: on.length, autoPub: autoPub.length, drafts: c.locations.reduce((a, l) => a + (draftsByLoc.get(l.id) ?? 0), 0), last };
  });
  const shown = onlyOn ? rows.filter((r) => r.on || r.c.automationPaused || r.drafts) : rows;
  const totalOn = rows.filter((r) => r.on).length;

  return (
    <>
      <PageHeader
        title="Automation overview"
        subtitle={`${totalOn} of ${rows.length} clients have auto-reply ON · ${rows.filter((r) => r.c.automationPaused).length} paused by TronX`}
        actions={<><Link className="btn" href="/admin">Admin</Link><Link className="btn" href="/admin/flagged">Flagged reviews</Link><Link className="btn" href={onlyOn ? "?show=all" : "?"}>{onlyOn ? "Show all clients" : "Only active / paused"}</Link></>}
      />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Client</th><th>Auto-reply</th><th>Auto-publish</th><th>Drafts</th><th>Last change</th><th>Portal</th><th>Override</th></tr></thead>
          <tbody>
            {shown.map(({ c, on, autoPub, drafts, last }) => (
              <tr key={c.id}>
                <td className="font-medium"><Link className="hover:underline" href={`/admin/clients/${c.id}`}>{c.name}</Link></td>
                <td>{c.automationPaused ? <span className="badge bg-amber-100 text-amber-800">paused{c.automationPausedReason ? `: ${c.automationPausedReason}` : ""}</span> : on ? <span className="badge bg-emerald-100 text-emerald-800">ON {on}/{c.locations.length}</span> : <span className="text-xs text-zinc-500">OFF</span>}</td>
                <td className="text-xs">{autoPub ? `${autoPub} location(s)` : "—"}</td>
                <td className="tabular-nums">{drafts}</td>
                <td className="text-xs">{last?.updatedBy ? `${last.updatedBy} · ${fmtDate(last.updatedAt, true)}` : "—"}</td>
                <td className="text-xs"><a className="text-brand-600 hover:underline" href={`/p/${c.slug}/automation`}>open</a></td>
                <td className="space-y-1 text-xs">
                  {c.automationPaused ? (
                    <form action={resumeAutomationAction.bind(null, c.id)}><button className="btn px-2 py-1 text-xs">Lift pause</button></form>
                  ) : (
                    <form action={pauseAutomationAction} className="flex gap-1">
                      <input type="hidden" name="clientId" value={c.id} />
                      <input name="reason" className="input w-32 px-2 py-1 text-xs" placeholder="reason (optional)" />
                      <button className="btn px-2 py-1 text-xs">Pause</button>
                    </form>
                  )}
                  {on > 0 && <form action={turnOffAutomationAction.bind(null, c.id)}><button className="btn px-2 py-1 text-xs">Switch all OFF</button></form>}
                </td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={7} className="text-zinc-500">No client has automation ON, paused or drafts waiting. <Link className="underline" href="?show=all">Show all clients</Link>.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-zinc-500">Pausing switches every location OFF and stops the client from switching it on in their portal. Per-location rules (tone, sign-off, mode) can be adjusted on each client&apos;s admin page.</p>
    </>
  );
}

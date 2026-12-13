import Link from "next/link";
import { ImportAllButton, RefreshLocationsButton, ResyncClientButton, SyncNowButton } from "@/components/admin/admin-buttons";
import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { GOOGLE_CONFIGURED } from "@/lib/env";
import { availableLocations, parseCache } from "@/lib/gbp/connections";
import { fmtDate } from "@/lib/utils";
import { disconnectGoogleAction, groupClientsAction, reassignCategoriesAction, ungroupAction } from "../../onboarding-actions";
import { requireAdminPage } from "./guard";
import { appUrl } from "@/lib/env";
import { groupCandidates } from "@/lib/groups";

export const metadata = { title: "Admin" };
export const maxDuration = 300;

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const sp = await searchParams;
  const user = await requireAdminPage();
  const [conns, clients, unrepliedRows, available] = await Promise.all([
    db.googleConnection.findMany({ where: { agencyId: user.agencyId }, orderBy: { createdAt: "asc" }, include: { _count: { select: { locations: true } } } }),
    db.client.findMany({
      where: { agencyId: user.agencyId, status: { not: "MERGED" } },
      orderBy: { name: "asc" },
      include: {
        locations: { select: { id: true, lastSyncedAt: true, lastSyncError: true, rule: { select: { autoReply: true } } } },
        users: { where: { role: "CLIENT" }, select: { email: true } },
        groupMembers: { select: { id: true, name: true, users: { where: { role: "CLIENT" }, select: { email: true } } } },
      },
    }),
    db.review.groupBy({ by: ["locationId"], where: { replyStatus: { not: "POSTED" }, location: { client: { agencyId: user.agencyId } } }, _count: { _all: true } }),
    availableLocations(user.agencyId),
  ]);
  const candidates = await groupCandidates(user.agencyId);
  const [flaggedOpen, autoOn] = await Promise.all([
    db.review.count({ where: { flagState: { in: ["FLAGGED", "REPORTED"] }, location: { client: { agencyId: user.agencyId } } } }),
    db.client.count({ where: { agencyId: user.agencyId, locations: { some: { rule: { autoReply: true } } } } }),
  ]);
  const base = appUrl();
  const catCounts = clients.reduce<Record<string, number>>((m, c) => ({ ...m, [c.category]: (m[c.category] ?? 0) + 1 }), {});
  const unrepliedByLoc = new Map(unrepliedRows.map((r) => [r.locationId, r._count._all]));
  const unassigned = available.filter((l) => !l.assignedTo).length;

  return (
    <>
      <PageHeader
        title="Admin"
        subtitle="Onboard clients from live Google Business Profile data, manage logins, sync and export."
        actions={
          <>
            <Link href="/admin/onboard" className="btn btn-primary">Onboard new client</Link>
            <Link href="/admin/logins" className="btn">Client logins</Link>
            <Link href="/admin/flagged" className="btn">Flagged reviews{flaggedOpen ? ` (${flaggedOpen})` : ""}</Link>
            <Link href="/admin/automation" className="btn">Automation{autoOn ? ` (${autoOn} ON)` : ""}</Link>
            <Link href="/admin/integrations" className="btn">Rankings &amp; AI</Link>
          </>
        }
      />
      {sp.connected && <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">Google account {String(sp.email ?? "")} connected — {String(sp.connected)} location(s) visible.</p>}
      {sp.error && <p className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">Google: {String(sp.error)}</p>}
      {sp.ungrouped && <p className="mb-4 rounded-lg bg-zinc-100 p-3 text-sm dark:bg-zinc-800">Brand group removed; members restored.</p>}
      {sp.deleted && <p className="mb-4 rounded-lg bg-zinc-100 p-3 text-sm dark:bg-zinc-800">Client deleted.</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card space-y-3 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Connected Google accounts</h2>
            {GOOGLE_CONFIGURED && <a className="btn btn-primary" href="/api/google/connect">Connect Google account</a>}
          </div>
          <table className="table">
            <thead><tr><th>Google login</th><th>Status</th><th>Locations visible</th><th>Imported</th><th>Last sync</th><th /></tr></thead>
            <tbody>
              {conns.map((c) => (
                <tr key={c.id}>
                  <td className="font-medium">{c.googleEmail}{c.lastError && <div className="max-w-md text-xs font-normal text-rose-600">{c.lastError}</div>}</td>
                  <td><span className={`badge ${c.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>{c.status.toLowerCase()}</span></td>
                  <td className="tabular-nums">{parseCache(c.locationsCache).length}<div className="text-[11px] text-zinc-400">{c.locationsCachedAt ? `as of ${fmtDate(c.locationsCachedAt, true)}` : ""}</div></td>
                  <td className="tabular-nums">{c._count.locations}</td>
                  <td className="text-xs">{c.lastSyncedAt ? fmtDate(c.lastSyncedAt, true) : "never"}</td>
                  <td className="space-y-1 text-right">
                    <RefreshLocationsButton connectionId={c.id} />
                    {user.role === "OWNER" && (
                      <form action={disconnectGoogleAction.bind(null, c.id)}>
                        <button className="btn px-2 py-1 text-xs">Disconnect</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
              {!conns.length && <tr><td colSpan={6} className="text-zinc-500">No Google account connected yet. Click “Connect Google account” and sign in with the Google login that has owner/manager access to the Business Profiles.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="card space-y-3">
          <h2 className="font-semibold">Actions</h2>
          <ImportAllButton unassigned={unassigned} />
          <p className="text-xs text-zinc-500">Creates one client per unassigned GBP location (name, address, location ID, account ID). Auto-reply OFF; nothing is posted.</p>
          <SyncNowButton />
          <p className="text-xs text-zinc-500">Reads new/updated reviews (incremental). Daily automatic sync at 10:41 IST.</p>
          <form method="post" action="/api/admin/export" className="space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <h3 className="text-sm font-semibold">Export clients &amp; logins (XLSX)</h3>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="createMissing" /> Create logins for clients without one</label>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="resetAll" /> Reset all client passwords (invalidates current ones)</label>
            <p className="text-[11px] text-zinc-500">Passwords appear only for logins created or reset in this export; others show “set — reset to view”.</p>
            <button className="btn w-full">Download XLSX</button>
          </form>
        </div>
      </div>

      <div className="card mt-4 overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Client</th><th>Category</th><th>Status</th><th>Locations</th><th>Last sync</th><th>Unreplied</th><th>Auto-reply</th><th>Login</th><th>Portal link</th><th /></tr></thead>
          <tbody>
            {clients.map((c) => {
              const syncs = c.locations.map((l) => l.lastSyncedAt?.getTime() ?? 0);
              const oldest = syncs.length ? Math.min(...syncs) : 0;
              const errors = c.locations.filter((l) => l.lastSyncError).length;
              const unreplied = c.locations.reduce((a, l) => a + (unrepliedByLoc.get(l.id) ?? 0), 0);
              const auto = c.locations.filter((l) => l.rule?.autoReply).length;
              return (
                <tr key={c.id}>
                  <td className="font-medium"><Link className="hover:underline" href={`/admin/clients/${c.id}`}>{c.name}</Link>{c.isGroup && <div className="text-[11px] font-normal text-zinc-500">brand group · {c.groupMembers.length} members</div>}</td>
                  <td className="text-xs">{c.category}{c.categorySource === "manual" ? " ✎" : ""}</td>
                  <td><span className={`badge ${c.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-zinc-200 text-zinc-700"}`}>{c.status.toLowerCase()}</span>{errors > 0 && <span className="ml-1 badge bg-rose-100 text-rose-700">{errors} sync error</span>}</td>
                  <td className="tabular-nums">{c.locations.length}</td>
                  <td className="text-xs">{!c.locations.length ? "—" : oldest ? fmtDate(new Date(oldest), true) : "pending"}</td>
                  <td className="tabular-nums">{unreplied}</td>
                  <td className="text-xs">{auto ? `ON (${auto}/${c.locations.length})` : "OFF"}</td>
                  <td className="text-xs">{c.users[0]?.email ?? c.groupMembers.flatMap((m) => m.users)[0]?.email ?? "—"}{c.isGroup && c.groupMembers.length > 1 ? ` +${c.groupMembers.flatMap((m) => m.users).length - 1}` : ""}</td>
                  <td className="text-xs"><a className="whitespace-nowrap text-brand-600 hover:underline" href={`/p/${c.slug}`}>{`${base}/p/${c.slug}`}</a></td>
                  <td className="whitespace-nowrap text-right">
                    <Link className="btn px-2 py-1 text-xs" href={`/admin/clients/${c.id}`}>Edit</Link> <ResyncClientButton clientId={c.id} small />
                  </td>
                </tr>
              );
            })}
            {!clients.length && <tr><td colSpan={10} className="text-zinc-500">No clients yet — connect Google, then onboard or import.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Categories</h2>
            <form action={reassignCategoriesAction}><button className="btn px-2 py-1 text-xs">Re-detect (keeps manual)</button></form>
          </div>
          <div className="flex flex-wrap gap-1.5">{Object.entries(catCounts).sort((a, b) => b[1] - a[1]).map(([k, n]) => <span key={k} className="badge bg-zinc-100 dark:bg-zinc-800">{k} · {n}</span>)}</div>
          <p className="text-xs text-zinc-500">Auto-assigned from the GBP primary category, falling back to the name. Edit per client (✎ = set manually).</p>
        </div>
        <div className="card space-y-3">
          <h2 className="font-semibold">Brand groups (multi-location portals)</h2>
          <p className="text-xs text-zinc-500">Grouping shows several locations in one portal with a location switcher. Member logins and passwords keep working. Fully reversible.</p>
          {clients.filter((c) => c.isGroup).map((g) => (
            <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 p-2 text-sm dark:border-zinc-800">
              <span><b>{g.name}</b> · {g.groupMembers.length} members · {g.locations.length} locations</span>
              <form action={ungroupAction.bind(null, g.id)}><button className="btn px-2 py-1 text-xs">Ungroup</button></form>
            </div>
          ))}
          {[...candidates.ruleBased.map((g) => ({ ...g, weak: false })), ...candidates.suggested.map((g) => ({ ...g, weak: true, existing: undefined }))].map((g) => (
            <form key={g.brand} action={groupClientsAction} className="space-y-1 rounded-lg border border-dashed border-zinc-300 p-2 text-sm dark:border-zinc-700">
              <input type="hidden" name="brand" value={g.existing?.name ?? g.brand} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span><b>{g.existing?.name ?? g.brand}</b> {g.weak ? <span className="badge bg-amber-50 text-amber-700">check: may be different owners</span> : <span className="badge bg-emerald-50 text-emerald-700">same brand</span>}</span>
                <button className="btn px-2 py-1 text-xs">{g.existing ? "Add to group" : `Group ${g.members.length}`}</button>
              </div>
              <div className="flex flex-wrap gap-x-3 text-xs text-zinc-500">{g.members.map((m) => <label key={m.id} className="flex items-center gap-1"><input type="checkbox" name="member" value={m.id} defaultChecked={!g.weak} />{m.name}</label>)}</div>
            </form>
          ))}
        </div>
      </div>
    </>
  );
}

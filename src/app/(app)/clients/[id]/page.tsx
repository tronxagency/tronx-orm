import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { SyncButton } from "@/components/sync-button";
import { DemoBadge, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { DEMO_MODE, GOOGLE_CONFIGURED, appUrl } from "@/lib/env";
import { canEdit, clientScope, requireUser } from "@/lib/session";
import { fmtDate } from "@/lib/utils";
import { addDemoLocationAction, deleteClientAction, rotateShareTokenAction, toggleShareAction } from "../../../actions";

export default async function ClientPage({ params, searchParams }: PageProps<"/clients/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const client = await db.client.findFirst({
    where: { id, ...clientScope(user) },
    include: {
      connections: { orderBy: { createdAt: "asc" } },
      locations: { orderBy: { title: "asc" }, include: { rule: true, _count: { select: { reviews: true } }, connection: true } },
      users: true,
    },
  });
  if (!client) notFound();
  const editor = canEdit(user);
  const shareUrl = `${appUrl()}/r/${client.shareToken}`;
  const month = new Date().toISOString().slice(0, 7);

  return (
    <>
      <PageHeader
        title={client.name}
        subtitle={
          <span className="inline-flex items-center gap-2">
            {[client.industry, client.city].filter(Boolean).join(" · ")} <DemoBadge show={client.isDemo} />
          </span>
        }
        actions={
          <>
            <Link className="btn" href={`/inbox?client=${client.id}`}>
              Inbox
            </Link>
            <Link className="btn" href={`/analytics?client=${client.id}`}>
              Analytics
            </Link>
            <a className="btn" href={`/api/reports/export?client=${client.id}&month=${month}`}>
              Export CSV
            </a>
            {editor && <SyncButton clientId={client.id} />}
          </>
        }
      />
      {sp.connected && <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">Google account connected — {String(sp.connected)} location(s) imported.</p>}
      {sp.error && <p className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">Google connection failed: {String(sp.error)}</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <h2 className="mb-3 font-semibold">Locations</h2>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Location</th>
                  <th>Reviews</th>
                  <th>Auto-reply</th>
                  <th>Last sync</th>
                </tr>
              </thead>
              <tbody>
                {client.locations.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <div className="font-medium">{l.title}</div>
                      <div className="text-xs text-zinc-500">{l.address}</div>
                      <div className="text-[11px] text-zinc-400">{l.googleAccountName}/{l.googleLocationName}</div>
                    </td>
                    <td className="tabular-nums">{l._count.reviews}</td>
                    <td>{l.rule?.autoReply ? `On (${l.rule.autoPostRatings || "none"}★ auto)` : "Approval only"}</td>
                    <td className="text-xs">{fmtDate(l.lastSyncedAt, true)}</td>
                  </tr>
                ))}
                {!client.locations.length && (
                  <tr>
                    <td colSpan={4} className="text-zinc-500">
                      No locations yet — connect the client&apos;s Google account.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card space-y-3">
            <h2 className="font-semibold">Google accounts</h2>
            <ul className="space-y-2 text-sm">
              {client.connections.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{c.googleEmail}</span>
                  <span className={`badge ${c.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : c.status === "DEMO" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"}`}>
                    {c.status.toLowerCase()}
                  </span>
                </li>
              ))}
              {!client.connections.length && <li className="text-zinc-500">None connected.</li>}
            </ul>
            {client.connections.some((c) => c.lastError) && (
              <p className="text-xs text-rose-600">{client.connections.find((c) => c.lastError)?.lastError}</p>
            )}
            {editor && (
              <>
                {GOOGLE_CONFIGURED ? (
                  <a className="btn btn-primary w-full" href={`/api/google/connect?client=${client.id}`}>
                    Connect Google Business account
                  </a>
                ) : (
                  <p className="text-xs text-zinc-500">Set AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET to enable the real Google connect flow (scope business.manage).</p>
                )}
                {DEMO_MODE && (
                  <form action={addDemoLocationAction.bind(null, client.id)}>
                    <button className="btn w-full">Add demo location</button>
                  </form>
                )}
              </>
            )}
          </div>

          <div className="card space-y-3">
            <h2 className="font-semibold">Client report link</h2>
            <p className="text-xs text-zinc-500">Read-only report the client can open without logging in.</p>
            {client.shareEnabled ? (
              <a href={`/r/${client.shareToken}`} target="_blank" className="flex items-center gap-1 break-all text-sm text-brand-600 hover:underline">
                {shareUrl} <ExternalLink size={13} className="shrink-0" />
              </a>
            ) : (
              <p className="text-sm text-zinc-500">Sharing is off.</p>
            )}
            {editor && (
              <div className="flex gap-2">
                <form action={toggleShareAction.bind(null, client.id)}>
                  <button className="btn">{client.shareEnabled ? "Disable link" : "Enable link"}</button>
                </form>
                <form action={rotateShareTokenAction.bind(null, client.id)}>
                  <button className="btn">New link</button>
                </form>
              </div>
            )}
            <Link className="text-sm text-brand-600 hover:underline" href={`/reports/print?client=${client.id}&month=${month}`}>
              Printable monthly report (PDF) →
            </Link>
          </div>

          {editor && (
          <div className="card space-y-2">
            <h2 className="font-semibold">Client logins</h2>
            <ul className="text-sm">
              {client.users.map((u) => (
                <li key={u.id}>{u.email}</li>
              ))}
              {!client.users.length && <li className="text-zinc-500">No client logins yet.</li>}
            </ul>
            <Link className="text-sm text-brand-600 hover:underline" href="/admin/logins">
              Manage client logins →
            </Link>
          </div>
          )}

          {user.role === "OWNER" && (
            <form action={deleteClientAction.bind(null, client.id)}>
              <button className="btn btn-danger w-full">Delete client</button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}

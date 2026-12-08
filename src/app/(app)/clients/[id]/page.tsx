import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { SyncButton } from "@/components/sync-button";
import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { canEdit, clientScope, requireUser } from "@/lib/session";
import { fmtDate } from "@/lib/utils";
import { rotateShareTokenAction, toggleShareAction } from "../../../actions";

export default async function ClientPage({ params }: PageProps<"/clients/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  const client = await db.client.findFirst({
    where: { AND: [{ id }, clientScope(user)] },
    include: {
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
            {[client.industry, client.city].filter(Boolean).join(" · ")}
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
                      {l.lastSyncError && <div className="text-[11px] text-rose-600">Sync error: {l.lastSyncError}</div>}
                    </td>
                    <td className="tabular-nums">{l._count.reviews}</td>
                    <td>{l.rule?.autoReply ? `On (${l.rule.autoPostRatings || "none"}★)` : "Off"}</td>
                    <td className="text-xs">{fmtDate(l.lastSyncedAt, true)}</td>
                  </tr>
                ))}
                {!client.locations.length && (
                  <tr>
                    <td colSpan={4} className="text-zinc-500">
                      No Google locations attached yet — add them in Admin.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-4">
          {editor && !user.viewingAs && (
            <div className="card space-y-2">
              <h2 className="font-semibold">Admin</h2>
              <p className="text-xs text-zinc-500">Contact: {[client.contactName, client.contactEmail, client.contactPhone].filter(Boolean).join(" · ") || "—"}</p>
              <p className="text-xs text-zinc-500">Status: {client.status.toLowerCase()}</p>
              <Link className="btn w-full" href={`/admin/clients/${client.id}`}>Edit client, locations &amp; reply settings</Link>
            </div>
          )}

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

        </div>
      </div>
    </>
  );
}

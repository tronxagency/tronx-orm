import Link from "next/link";
import { notFound } from "next/navigation";
import { AttachLocations, ResyncClientButton } from "@/components/admin/admin-buttons";
import { ClientLoginTools } from "@/components/admin/login-tools";
import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { availableLocations } from "@/lib/gbp/connections";
import { mapsLink, resourceId } from "@/lib/gbp/types";
import { fmtDate } from "@/lib/utils";
import { appUrl } from "@/lib/env";
import { CATEGORIES } from "@/lib/category";
import { signOffForInput } from "@/lib/reply-rules";
import { updateRuleAction } from "../../../../actions";
import { viewAsClientAction } from "../../../../admin-actions";
import { deleteClientAction, detachLocationAction, setClientStatusAction, updateClientAction } from "../../../../onboarding-actions";
import { requireAdminPage } from "../../guard";

export const maxDuration = 300;

export default async function AdminClient({ params, searchParams }: PageProps<"/admin/clients/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireAdminPage();
  const client = await db.client.findFirst({
    where: { id, agencyId: user.agencyId },
    include: { locations: { orderBy: { title: "asc" }, include: { rule: true, connection: { select: { googleEmail: true } }, _count: { select: { reviews: true } } } }, users: { where: { role: "CLIENT" } }, groupMembers: { select: { id: true, name: true, users: { where: { role: "CLIENT" }, select: { id: true, email: true, loginEmail: true, disabled: true } } } } },
  });
  if (!client) notFound();
  const unreplied = await db.review.count({ where: { location: { clientId: client.id }, replyStatus: { not: "POSTED" } } });
  const available = await availableLocations(user.agencyId);
  const disabled = client.status === "DISABLED";
  const portalBase = appUrl();

  return (
    <>
      <PageHeader
        title={client.name}
        subtitle={`${client.locations.length} location(s) · ${unreplied} unreplied · ${disabled ? "DISABLED" : "active"}`}
        actions={
          <>
            <Link className="btn" href={`/clients/${client.id}`}>Client workspace</Link>
            <ResyncClientButton clientId={client.id} />
            <form action={viewAsClientAction.bind(null, client.id)}><button className="btn">View client portal</button></form>
          </>
        }
      />
      {sp.error === "group" && <p className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">This is a brand group. Ungroup it on the Admin page first (members are restored).</p>}
      {client.mergedIntoId && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">This client is grouped into a brand portal; its locations and logins now show under the group.</p>}
      {sp.error === "email" && <p className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">Login email not saved: {typeof sp.m === "string" ? sp.m : "invalid email"}</p>}
      {sp.error === "confirm" && <p className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">Type the exact client name to confirm deletion.</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <form action={updateClientAction} className="card space-y-3 lg:col-span-2">
          <h2 className="font-semibold">Client details</h2>
          <input type="hidden" name="clientId" value={client.id} />
          <div className="grid gap-3 sm:grid-cols-2">
            {([["name", "Name *", client.name], ["contactName", "Contact name", client.contactName], ["contactEmail", "Contact / login email", client.contactEmail], ["contactPhone", "Contact phone", client.contactPhone], ["industry", "Industry", client.industry], ["city", "City", client.city]] as const).map(([k, l, v]) => (
              <div key={k}>
                <label className="label">{l}</label>
                <input name={k} defaultValue={v ?? ""} required={k === "name"} className="input" />
              </div>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label">Category <span className="text-zinc-400">({client.categorySource === "manual" ? "set manually" : `auto from ${client.categorySource === "gbp" ? "GBP category" : "name"}`})</span></label>
              <select name="category" defaultValue={client.categorySource === "manual" ? client.category : ""} className="input">
                <option value="">Keep: {client.category}</option>
                <option value="auto">Auto-detect again</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Logo URL (https)</label>
              <input name="logoUrl" defaultValue={client.logoUrl ?? ""} className="input" placeholder="https://…/logo.png" />
            </div>
            <div>
              <label className="label">Brand colour</label>
              <input name="color" type="color" defaultValue={client.color} className="input h-10 p-1" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn btn-primary">Save details</button>
            <span className="text-xs text-zinc-500">Portal: <a className="text-brand-600 hover:underline" href={`/p/${client.slug}`}>{portalBase}/p/{client.slug}</a></span>
          </div>
        </form>

        <div className="space-y-4">
          <div className="card space-y-2">
            <h2 className="font-semibold">Logins</h2>
            <ul className="space-y-0.5 text-sm">{[...client.users, ...client.groupMembers.flatMap((m) => m.users)].map((u) => <li key={u.id}>{u.email}{u.loginEmail ? <span className="text-zinc-500"> · also signs in as <b>{u.loginEmail}</b></span> : null}{u.disabled ? " (disabled)" : ""}</li>)}{!client.users.length && !client.groupMembers.some((m) => m.users.length) && <li className="text-zinc-500">No client login.</li>}</ul>
            {client.isGroup && <p className="text-xs text-zinc-500">Brand group of {client.groupMembers.length}: member logins open this group portal.</p>}
            <p className="text-xs text-zinc-500">The contact / login email signs in with the same password as the login ID.</p>
            <ClientLoginTools clientId={client.id} hasLogin={!!(client.users.length || client.groupMembers.some((m) => m.users.length))} />
            <Link className="text-sm text-brand-600 hover:underline" href="/admin/logins">All logins (create / disable / unlock) →</Link>
          </div>
          <div className="card space-y-2">
            <h2 className="font-semibold">Status</h2>
            <p className="text-xs text-zinc-500">Disabled clients are not synced and their logins can&apos;t sign in.</p>
            <form action={setClientStatusAction.bind(null, client.id, disabled ? "ACTIVE" : "DISABLED")}>
              <button className="btn w-full">{disabled ? "Enable client" : "Disable client"}</button>
            </form>
          </div>
          {user.role === "OWNER" && (
            <form action={deleteClientAction} className="card space-y-2">
              <h2 className="font-semibold text-rose-600">Delete client</h2>
              <p className="text-xs text-zinc-500">Deletes this client&apos;s data in TronX ORM (reviews copy, logins, dashboards). Nothing changes on Google.</p>
              <input type="hidden" name="clientId" value={client.id} />
              <input name="confirm" className="input" placeholder={`Type “${client.name}” to confirm`} />
              <button className="btn btn-danger w-full">Delete permanently</button>
            </form>
          )}
        </div>
      </div>

      <div className="card mt-4 space-y-3">
        <h2 className="font-semibold">Locations &amp; reply settings</h2>
        {client.locations.map((l) => {
          const r = l.rule;
          const reply = new Set((r?.replyRatings ?? "1,2,3,4,5").split(","));
          return (
            <div key={l.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 text-sm">
                  <div className="font-medium">{l.title}</div>
                  <div className="text-xs text-zinc-500">{l.address}</div>
                  <div className="text-[11px] text-zinc-400">
                    Account {resourceId(l.googleAccountName)} · Location {resourceId(l.googleLocationName)}{l.placeId ? ` · Place ${l.placeId}` : ""} · via {l.connection?.googleEmail ?? "no connection"}
                    {mapsLink(l) && <> · <a className="hover:underline" href={mapsLink(l)} target="_blank" rel="noreferrer">Maps</a></>}
                  </div>
                  <div className="text-xs text-zinc-500">{l._count.reviews} reviews · last sync {l.lastSyncedAt ? fmtDate(l.lastSyncedAt, true) : "never"}</div>
                  {l.lastSyncError && <div className="text-xs text-rose-600">Sync error: {l.lastSyncError}</div>}
                </div>
                <form action={detachLocationAction.bind(null, l.id)}><button className="btn px-2 py-1 text-xs">Remove from client</button></form>
              </div>
              <form action={updateRuleAction} className="mt-3 grid gap-3 text-sm md:grid-cols-5">
                <input type="hidden" name="locationId" value={l.id} />
                <input type="hidden" name="maxAgeDays" value={r?.maxAgeDays ?? 30} />
                {r?.skipSuspectedFake !== false && <input type="hidden" name="skipSuspectedFake" value="on" />}
                {r?.customInstructions && <input type="hidden" name="customInstructions" value={r.customInstructions} />}
                <label className="flex items-center gap-2"><input type="checkbox" name="autoReply" defaultChecked={!!r?.autoReply} /> Auto-reply</label>
                <select name="mode" defaultValue={r?.mode ?? "draft"} className="input" title="Mode"><option value="draft">Drafts for approval</option><option value="auto">Auto-publish</option></select>
                <select name="tone" defaultValue={r?.tone ?? "friendly"} className="input">
                  <option value="friendly">Friendly</option><option value="warm-elegant">Warm &amp; elegant</option><option value="formal">Formal</option><option value="casual">Casual</option><option value="warm">Warm</option><option value="concise">Concise</option>
                </select>
                <input name="signOff" defaultValue={signOffForInput(r?.signOff ?? `Team ${client.name}`)} className="input" title="Formal two-line sign-offs: type “Warm regards, Team Name”" />
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <label key={n} className="flex items-center gap-1">
                      <input type="checkbox" name={`reply_${n}`} defaultChecked={reply.has(String(n))} />
                      {n}★
                    </label>
                  ))}
                </div>
                <button className="btn">Save</button>
              </form>
            </div>
          );
        })}
        {!client.locations.length && <p className="text-sm text-zinc-500">No locations attached.</p>}
        <details className="rounded-lg border border-dashed border-zinc-300 p-3 dark:border-zinc-700">
          <summary className="cursor-pointer text-sm font-medium">Attach more Google locations</summary>
          <div className="mt-3">
            <AttachLocations clientId={client.id} locations={available.map((l) => ({ name: l.name, title: l.title, address: l.address, accountName: l.accountName, accountDisplayName: l.accountDisplayName, googleEmail: l.googleEmail, assignedTo: l.assignedTo }))} />
          </div>
        </details>
      </div>
    </>
  );
}

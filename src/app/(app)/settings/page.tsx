import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { AI_CONFIGURED, DEMO_MODE, GOOGLE_CONFIGURED, appUrl } from "@/lib/env";
import { requireUser } from "@/lib/session";
import { fmtDate } from "@/lib/utils";
import { inviteUserAction, removeUserAction } from "../../actions";

export const metadata = { title: "Settings" };

function Check({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  return (
    <li className="flex items-start gap-3 text-sm">
      <span className={`mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full ${ok ? "bg-emerald-500" : "bg-amber-500"}`} />
      <div>
        <div className="font-medium">{label}</div>
        <div className="text-xs text-zinc-500">{hint}</div>
      </div>
    </li>
  );
}

export default async function Settings() {
  const user = await requireUser();
  if (user.role === "CLIENT") redirect("/overview");
  const [users, clients] = await Promise.all([
    db.user.findMany({ where: { agencyId: user.agencyId }, orderBy: [{ role: "asc" }, { email: "asc" }], include: { client: true } }),
    db.client.findMany({ where: { agencyId: user.agencyId }, orderBy: { name: "asc" } }),
  ]);
  const canManage = user.role === "OWNER" || user.role === "MANAGER";
  return (
    <>
      <PageHeader title="Settings" subtitle={user.agency.name} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <h2 className="mb-3 font-semibold">Team &amp; client logins</h2>
          <table className="table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Role</th>
                <th>Client</th>
                <th>Last login</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    {u.email}
                    {u.isDemo && <span className="ml-1 text-xs text-amber-600">(demo)</span>}
                  </td>
                  <td>{u.role.toLowerCase()}</td>
                  <td>{u.client?.name ?? "—"}</td>
                  <td className="text-xs">{fmtDate(u.lastLogin, true)}</td>
                  <td>
                    {user.role === "OWNER" && u.id !== user.id && (
                      <form action={removeUserAction.bind(null, u.id)}>
                        <button className="text-xs text-rose-600 hover:underline">Remove</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {canManage && (
            <form action={inviteUserAction} className="mt-4 flex flex-wrap items-end gap-3">
              <div className="min-w-56 flex-1">
                <label className="label">Google email</label>
                <input name="email" type="email" required className="input" placeholder="name@gmail.com" />
              </div>
              <div>
                <label className="label">Role</label>
                <select name="role" className="input" defaultValue="MANAGER">
                  {user.role === "OWNER" && <option value="OWNER">Owner</option>}
                  <option value="MANAGER">Manager</option>
                  <option value="VIEWER">Viewer</option>
                  <option value="CLIENT">Client (read-only)</option>
                </select>
              </div>
              <div>
                <label className="label">Client (for client role)</label>
                <select name="clientId" className="input">
                  <option value="">—</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <button className="btn btn-primary">Add user</button>
            </form>
          )}
          <p className="mt-3 text-xs text-zinc-500">Added users sign in with Google using that exact email. Owners/managers edit; viewers read; client users only see their own workspace.</p>
        </div>
        <div className="card">
          <h2 className="mb-3 font-semibold">Setup status</h2>
          <ul className="space-y-3">
            <Check ok={GOOGLE_CONFIGURED} label="Google OAuth client" hint="AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET — agency login + client connect" />
            <Check ok={!!process.env.TOKEN_ENCRYPTION_KEY} label="Token encryption key" hint="TOKEN_ENCRYPTION_KEY (32 bytes) encrypts refresh tokens" />
            <Check ok={AI_CONFIGURED} label="AI drafting" hint="AI_GATEWAY_API_KEY or OPENAI_API_KEY; falls back to house templates" />
            <Check ok={!!process.env.CRON_SECRET} label="Cron secret" hint="CRON_SECRET protects /api/cron/sync" />
            <Check ok={!DEMO_MODE} label={DEMO_MODE ? "Demo mode is ON" : "Live mode"} hint="DEMO_MODE=true enables demo login + sample data" />
          </ul>
          <p className="mt-4 break-all text-xs text-zinc-500">OAuth redirect URIs: {appUrl()}/api/auth/callback/google and {appUrl()}/api/google/callback</p>
        </div>
      </div>
    </>
  );
}

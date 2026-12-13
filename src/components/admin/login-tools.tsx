"use client";

import { useState, useTransition } from "react";
import { adminResetClientPasswordAction, buildPortalInviteAction } from "@/app/admin-actions";

/** Reset password (shown once) + build a portal invite email (copy only, never sent). */
export function ClientLoginTools({ clientId, hasLogin }: { clientId: string; hasLogin: boolean }) {
  const [pending, start] = useTransition();
  const [pw, setPw] = useState<{ login: string; loginEmail?: string | null; password: string } | null>(null);
  const [invite, setInvite] = useState<{ to: string | null; subject: string; body: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (k: string, v: string) => navigator.clipboard?.writeText(v).then(() => setCopied(k));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn text-sm"
          disabled={pending || !hasLogin}
          onClick={() => {
            if (!confirm("Generate a new password for this client's portal login? Their current password stops working immediately.")) return;
            setErr(null);
            start(async () => {
              const r = await adminResetClientPasswordAction(clientId);
              if (r.ok && r.password && r.login) setPw({ login: r.login, loginEmail: r.loginEmail, password: r.password });
              else setErr(r.error ?? "Could not reset the password.");
            });
          }}
        >
          Reset password
        </button>
        <button
          type="button"
          className="btn text-sm"
          disabled={pending || !hasLogin}
          onClick={() => {
            setErr(null);
            start(async () => {
              const r = await buildPortalInviteAction(clientId);
              if ("error" in r) setErr(r.error);
              else setInvite(r);
            });
          }}
        >
          Send portal invite…
        </button>
      </div>
      {err && <p className="text-xs text-rose-600">{err}</p>}
      {pw && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-semibold">New password: shown once. Copy it now.</p>
          <p className="mt-1">Login: {pw.loginEmail ? <><b>{pw.loginEmail}</b> or {pw.login}</> : <b>{pw.login}</b>}</p>
          <p className="mt-1 flex items-center gap-2">
            Password: <code className="rounded bg-white px-1.5 py-0.5 font-mono text-sm dark:bg-zinc-900">{pw.password}</code>
            <button type="button" className="underline" onClick={() => copy("pw", pw.password)}>{copied === "pw" ? "Copied" : "Copy"}</button>
          </p>
          <button type="button" className="mt-2 underline" onClick={() => setPw(null)}>Hide</button>
        </div>
      )}
      {invite && (
        <div className="space-y-1 rounded-lg border border-zinc-200 p-3 text-xs dark:border-zinc-700">
          <p className="font-semibold">Invite email (not sent: copy it into your email)</p>
          <p>To: {invite.to ?? <span className="text-rose-600">set a login email first</span>}</p>
          <p>Subject: {invite.subject}</p>
          <textarea readOnly className="input h-48 w-full font-mono text-xs" value={invite.body} />
          <div className="flex gap-3">
            <button type="button" className="underline" onClick={() => copy("inv", `Subject: ${invite.subject}\n\n${invite.body}`)}>{copied === "inv" ? "Copied" : "Copy email"}</button>
            <button type="button" className="underline" onClick={() => setInvite(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

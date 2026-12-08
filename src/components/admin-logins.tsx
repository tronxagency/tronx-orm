"use client";

import { useState, useTransition } from "react";
import { createClientLoginAction, importClientLoginsAction, resetClientPasswordAction, setClientLoginDisabledAction, unlockClientLoginAction, viewAsClientAction, type CreatedLogin } from "@/app/admin-actions";
import { fmtDate } from "@/lib/utils";

interface Row {
  id: string;
  login: string;
  clientId: string;
  client: string;
  disabled: boolean;
  locked: boolean;
  lastLogin: string | null;
  hasPassword: boolean;
}

export function AdminLogins({ clients, users }: { clients: { id: string; name: string }[]; users: Row[] }) {
  const [pending, start] = useTransition();
  const [shown, setShown] = useState<CreatedLogin[]>([]);
  const [errors, setErrors] = useState<string[]>([]);

  return (
    <div className="space-y-6">
      {(shown.length > 0 || errors.length > 0) && (
        <div className="card border-amber-300 bg-amber-50 dark:bg-amber-500/10">
          <h3 className="mb-2 text-sm font-semibold">Results — passwords are shown once only, copy them now</h3>
          {errors.map((e) => (
            <p key={e} className="text-sm text-rose-600">{e}</p>
          ))}
          <table className="table">
            <thead>
              <tr><th>Client</th><th>Login</th><th>Password</th><th>Status</th></tr>
            </thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={i}>
                  <td>{r.client}</td>
                  <td>{r.login}</td>
                  <td className="font-mono">{r.password ?? "—"}</td>
                  <td>{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="btn mt-3" onClick={() => { setShown([]); setErrors([]); }}>Hide</button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <form
          className="card space-y-3"
          action={(fd) =>
            start(async () => {
              const r = await createClientLoginAction(fd);
              setShown([r]);
              setErrors([]);
            })
          }
        >
          <h3 className="font-semibold">Create a client login</h3>
          <div>
            <label className="label">Client</label>
            <select name="clientId" className="input" required>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Login email or ID</label>
            <input name="login" className="input" placeholder="owner@restaurant.com or restaurant@tronx-orm" required />
          </div>
          <div>
            <label className="label">Password (leave blank to generate a strong one)</label>
            <input name="password" type="text" className="input" autoComplete="off" />
          </div>
          <button className="btn btn-primary" disabled={pending}>Create login</button>
        </form>

        <form
          className="card space-y-3"
          action={(fd) =>
            start(async () => {
              const r = await importClientLoginsAction(fd);
              setShown(r.results);
              setErrors(r.errors);
            })
          }
        >
          <h3 className="font-semibold">Bulk import (CSV or XLSX)</h3>
          <p className="text-xs text-zinc-500">Columns: <b>Client</b>, <b>Login email</b>, optional <b>Password</b> (blank = generated). Existing logins are skipped. The credentials sheet works as-is.</p>
          <input name="file" type="file" accept=".csv,.xlsx" className="input" required />
          <button className="btn btn-primary" disabled={pending}>Import</button>
        </form>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr><th>Client</th><th>Login</th><th>Status</th><th>Last login</th><th /></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td className="font-medium">{u.client}</td>
                <td>{u.login}</td>
                <td>
                  {u.disabled ? <span className="badge bg-zinc-200 text-zinc-700">disabled</span> : u.locked ? <span className="badge bg-rose-100 text-rose-700">locked</span> : <span className="badge bg-emerald-100 text-emerald-800">active</span>}
                  {!u.hasPassword && <span className="ml-1 text-xs text-zinc-500">(no password set)</span>}
                </td>
                <td className="text-xs">{u.lastLogin ? fmtDate(u.lastLogin, true) : "never"}</td>
                <td className="space-x-1 whitespace-nowrap text-right">
                  <button className="btn px-2 py-1 text-xs" disabled={pending} onClick={() => start(() => viewAsClientAction(u.clientId))}>View as client</button>
                  <button
                    className="btn px-2 py-1 text-xs"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const r = await resetClientPasswordAction(u.id);
                        setShown([{ client: u.client, login: r.login, password: r.password, status: "password reset" }]);
                        setErrors([]);
                      })
                    }
                  >
                    Reset password
                  </button>
                  {u.locked && <button className="btn px-2 py-1 text-xs" disabled={pending} onClick={() => start(() => unlockClientLoginAction(u.id))}>Unlock</button>}
                  <button className="btn px-2 py-1 text-xs" disabled={pending} onClick={() => start(() => setClientLoginDisabledAction(u.id, !u.disabled))}>{u.disabled ? "Enable" : "Disable"}</button>
                </td>
              </tr>
            ))}
            {!users.length && <tr><td colSpan={5} className="text-zinc-500">No client logins yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

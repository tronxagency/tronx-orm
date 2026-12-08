"use client";

import { useState, useTransition } from "react";
import { changePasswordAction } from "@/app/admin-actions";

export function ChangePasswordForm() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-3"
      action={(fd) =>
        start(async () => {
          const r = await changePasswordAction(fd);
          setMsg({ ok: r.ok, text: r.ok ? "Password changed." : (r.error ?? "Failed") });
        })
      }
    >
      {(["current", "next", "confirm"] as const).map((k) => (
        <div key={k}>
          <label className="label">{k === "current" ? "Current password" : k === "next" ? "New password (10+ chars, upper, lower, number)" : "Confirm new password"}</label>
          <input name={k} type="password" required autoComplete={k === "current" ? "current-password" : "new-password"} className="input" />
        </div>
      ))}
      <button className="btn btn-primary" disabled={pending}>
        {pending ? "Saving…" : "Change password"}
      </button>
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-600" : "text-rose-600"}`}>{msg.text}</p>}
    </form>
  );
}

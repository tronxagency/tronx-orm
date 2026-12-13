"use client";

import { useState, useTransition } from "react";
import { runWeeklyNowAction } from "@/app/admin-integration-actions";

export function RunWeeklyButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div>
      <button className="btn" disabled={pending} onClick={() => start(async () => setMsg(await runWeeklyNowAction().catch((e) => ({ ok: false, text: String(e?.message ?? e) }))))}>
        {pending ? "Running… (up to 3 min)" : "Run weekly refresh now"}
      </button>
      {msg && <p className={`mt-1 text-xs ${msg.ok ? "text-emerald-600" : "text-rose-600"}`}>{msg.text}</p>}
    </div>
  );
}

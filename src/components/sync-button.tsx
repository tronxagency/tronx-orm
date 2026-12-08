"use client";

import { useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { syncClientAction } from "@/app/actions";

export function SyncButton({ clientId }: { clientId: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        className="btn btn-primary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await syncClientAction(clientId);
            const t = res.reduce((a, r) => ({ c: a.c + r.created, p: a.p + r.autoPosted, q: a.q + r.queued, e: a.e + (r.error ? 1 : 0) }), { c: 0, p: 0, q: 0, e: 0 });
            setMsg(`${t.c} new · ${t.p} auto-replied · ${t.q} queued${t.e ? ` · ${t.e} error(s)` : ""}`);
          })
        }
      >
        <RefreshCw size={15} className={pending ? "animate-spin" : ""} /> Sync now
      </button>
      {msg && <span className="text-xs text-zinc-500">{msg}</span>}
    </span>
  );
}

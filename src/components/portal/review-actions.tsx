"use client";

import { useState, useTransition } from "react";
import { approveDraftAction, suggestReplyAction } from "@/app/portal-actions";

export function ReviewActions({ reviewId, draft, approved, canAct }: { reviewId: string; draft: string | null; approved: boolean; canAct: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(draft ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!canAct) return draft ? <p className="text-xs text-zinc-500">Draft waiting{approved ? " · approved by client" : ""} (agency view, read-only)</p> : null;
  return (
    <div className="space-y-2">
      {draft && !open && (
        <div className="rounded-lg border border-dashed border-zinc-300 p-3 text-sm dark:border-zinc-700">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Suggested reply (not yet on Google)</p>
          <p className="whitespace-pre-wrap">{draft}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {draft && !approved && !open && (
          <button className="btn btn-primary text-xs" disabled={pending} onClick={() => start(async () => { const r = await approveDraftAction(reviewId); setMsg(r.ok ? "Approved. Our team will post it." : r.error ?? "Failed"); })}>
            Approve this reply
          </button>
        )}
        {approved && !open && <span className="badge bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">Approved · our team will post it</span>}
        {!open && (
          <button className="btn text-xs" onClick={() => { setOpen(true); setText(draft ?? ""); }}>
            {draft ? "Edit / suggest changes" : "Suggest a reply"}
          </button>
        )}
      </div>
      {open && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await suggestReplyAction(reviewId, text);
              setMsg(r.ok ? "Sent to our team. They will review and post it." : r.error ?? "Failed");
              if (r.ok) setOpen(false);
            });
          }}
        >
          <textarea className="input min-h-24 text-sm" value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} placeholder="Write the reply you'd like us to post…" />
          <div className="flex gap-2">
            <button className="btn btn-primary text-xs" disabled={pending}>{pending ? "Sending…" : "Send to agency"}</button>
            <button type="button" className="btn text-xs" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
      {msg && <p className="text-xs text-zinc-500">{msg}</p>}
    </div>
  );
}

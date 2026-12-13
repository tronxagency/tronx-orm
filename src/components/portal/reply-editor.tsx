"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type R = { id: string; replyText: string | null; replyStatus: string; draftReply: string | null; draftSource: string | null; replyError: string | null; replyEditedAt: string | null };
type Rev = { action: string; text: string; actor: string; createdAt: string };

async function call(url: string, body?: unknown) {
  const res = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({ ok: false, error: "Unexpected response" }));
  return { status: res.status, ...json } as { status: number; ok: boolean; error?: string; message?: string; text?: string; revisions?: Rev[] };
}

export function ReplyEditor({ review, canAct, color }: { review: R; canAct: boolean; color: string }) {
  const router = useRouter();
  const live = review.replyStatus === "POSTED" && !!review.replyText;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [history, setHistory] = useState<Rev[] | null>(null);
  const [pending, start] = useTransition();
  const url = `/api/portal/reviews/${review.id}`;

  if (!canAct)
    return review.draftReply ? <p className="text-xs text-zinc-500">Draft waiting for the owner (agency view, read-only)</p> : null;

  const begin = (initial: string) => {
    setText(initial);
    setOpen(true);
    setMsg(null);
  };
  const run = (body: Record<string, unknown>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    start(async () => {
      const r = await call(`${url}/reply`, body);
      if (body.action === "generate" && r.ok && r.text) {
        setText(r.text);
        setMsg({ ok: true, text: "Suggested reply added. Review it before publishing." });
        return;
      }
      setMsg({ ok: r.ok, text: r.message ?? r.error ?? (r.ok ? "Done." : "Failed.") });
      if (r.ok) setOpen(false);
      router.refresh();
    });
  };

  return (
    <div className="space-y-2">
      {review.replyError && !open && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Last publish attempt failed. Your text is saved as a draft below.</p>
      )}
      {review.draftReply && !open && (
        <div className="rounded-lg border border-dashed border-zinc-300 p-3 text-sm dark:border-zinc-700">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">
            {live ? "Edited reply (draft, not yet on Google)" : `Draft reply${review.draftSource === "automation" || review.draftSource === "ai" || review.draftSource === "template" ? " by automation" : ""} (not yet on Google)`}
          </p>
          <p className="whitespace-pre-wrap">{review.draftReply}</p>
        </div>
      )}
      {!open && (
        <div className="flex flex-wrap gap-2">
          {review.draftReply && (
            <>
              <button className="btn text-xs text-white" style={{ background: color, borderColor: color }} disabled={pending} onClick={() => run({ action: "publish", text: review.draftReply }, live ? "Replace the live reply on Google with this draft?" : "Publish this reply publicly on Google?")}>
                {live ? "Approve & update on Google" : "Approve & publish"}
              </button>
              <button className="btn text-xs" onClick={() => begin(review.draftReply ?? "")}>Edit draft</button>
              <button className="btn text-xs" disabled={pending} onClick={() => run({ action: "reject" })}>Reject draft</button>
            </>
          )}
          {!review.draftReply && live && <button className="btn text-xs font-medium" style={{ color, borderColor: color }} title="Change the reply that is already live on Google" onClick={() => begin(review.replyText ?? "")}>✎ Edit sent reply</button>}
          {!review.draftReply && !live && <button className="btn text-xs text-white" style={{ background: color, borderColor: color }} onClick={() => begin("")}>Reply</button>}
          <button
            className="btn text-xs"
            onClick={() =>
              history
                ? setHistory(null)
                : start(async () => {
                    const r = await call(`${url}/history`);
                    setHistory(r.revisions ?? []);
                  })
            }
          >
            {history ? "Hide history" : "History"}
          </button>
        </div>
      )}
      {open && (
        <div className="space-y-2">
          <textarea className="input min-h-28 text-sm" value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} placeholder="Write your public reply…" autoFocus />
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn text-xs text-white" style={{ background: color, borderColor: color }} disabled={pending || text.trim().length < 2} onClick={() => run({ action: "publish", text }, live ? "Update your live reply on Google? Customers will see the new text." : "Publish this reply publicly on Google?")}>
              {pending ? "Working…" : live ? "Update on Google" : "Publish to Google"}
            </button>
            <button className="btn text-xs" disabled={pending || text.trim().length < 2} onClick={() => run({ action: "draft", text })}>Save draft</button>
            <button className="btn text-xs" disabled={pending} onClick={() => run({ action: "generate" })}>Suggest reply</button>
            <button className="btn text-xs" onClick={() => setOpen(false)}>Cancel</button>
            <span className="ml-auto text-[11px] text-zinc-400">{text.length}/4000</span>
          </div>
        </div>
      )}
      {msg && <p className={`text-xs ${msg.ok ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>{msg.text}</p>}
      {history && (
        <ul className="space-y-1 rounded-lg bg-zinc-50 p-2 text-xs dark:bg-zinc-900">
          {history.length === 0 && <li className="text-zinc-500">No reply history recorded in the portal yet.</li>}
          {history.map((h, i) => (
            <li key={i}>
              <span className="font-medium">{h.action.replace("_", " ").toLowerCase()}</span> · {new Date(h.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST · {h.actor}
              <div className="line-clamp-2 whitespace-pre-wrap text-zinc-500">{h.text}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

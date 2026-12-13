"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

const REASONS: Record<string, string> = {
  SPAM_FAKE: "Spam / fake review",
  CONFLICT: "Conflict of interest",
  OFF_TOPIC: "Off-topic",
  PROFANITY: "Profanity / harassment",
  NEVER_VISITED: "Never visited",
  OTHER: "Other",
};
const STATE_LABEL: Record<string, string> = { FLAGGED: "Flagged", REPORTED: "Reported to Google", RESOLVED: "Resolved", DISMISSED: "Dismissed" };
const STATE_CLS: Record<string, string> = {
  FLAGGED: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  REPORTED: "bg-sky-50 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300",
  RESOLVED: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  DISMISSED: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
};

export function FlagBadge({ state, reason }: { state: string; reason?: string | null }) {
  if (!state || state === "NONE") return null;
  return <span className={`badge ${STATE_CLS[state] ?? ""}`}>{STATE_LABEL[state] ?? state}{reason ? ` · ${REASONS[reason] ?? reason}` : ""}</span>;
}

export function FlagControls({ reviewId, state, rating, mapsUrl, canAct, recommended }: { reviewId: string; state: string; rating: number; mapsUrl: string | null; canAct: boolean; recommended?: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(recommended && recommended in REASONS ? recommended : "SPAM_FAKE");
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!canAct) return null;
  const act = (action: string, extra: Record<string, unknown> = {}) =>
    start(async () => {
      const res = await fetch(`/api/portal/reviews/${reviewId}/flag`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
      const j = await res.json().catch(() => ({}));
      setMsg(j.ok ? null : j.error ?? "Failed");
      if (j.ok) setOpen(false);
      router.refresh();
    });
  const googleLink = mapsUrl && (
    <a className="btn text-xs" href={mapsUrl} target="_blank" rel="noreferrer" title="Open the listing on Google Maps → Reviews → ⋮ next to the review → Report review">
      Open on Google to report ↗
    </a>
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {state === "NONE" && !open && (
          <>
            {recommended && googleLink}
            <button className="btn text-xs" onClick={() => setOpen(true)}>⚑ Flag / Report review</button>
            {rating <= 2 && <button className="btn text-xs" disabled={pending} onClick={() => act("resolve")}>Mark resolved</button>}
          </>
        )}
        {state === "FLAGGED" && (
          <>
            {googleLink}
            <button className="btn text-xs" disabled={pending} onClick={() => act("reported")}>I reported it to Google</button>
            <button className="btn text-xs" disabled={pending} onClick={() => act("dismiss")}>Dismiss</button>
            <button className="btn text-xs" disabled={pending} onClick={() => act("clear")}>Remove flag</button>
          </>
        )}
        {state === "REPORTED" && (
          <>
            {googleLink}
            <button className="btn text-xs" disabled={pending} onClick={() => act("resolve")}>Google removed it / resolved</button>
            <button className="btn text-xs" disabled={pending} onClick={() => act("dismiss")}>Google kept it / dismiss</button>
          </>
        )}
        {(state === "RESOLVED" || state === "DISMISSED") && <button className="btn text-xs" disabled={pending} onClick={() => act("clear")}>Reopen</button>}
      </div>
      {open && (
        <div className="space-y-2 rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
          <label className="label">Why should Google remove this review?</label>
          <select className="input text-sm" value={reason} onChange={(e) => setReason(e.target.value)}>
            {Object.entries(REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <textarea className="input min-h-16 text-sm" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Notes for TronX (optional): bill number, why you think it's fake…" />
          <p className="text-[11px] text-zinc-500">Google has no API for reporting. After flagging, use “Open on Google to report” (⋮ next to the review → Report review). TronX sees every flag and follows up.</p>
          <div className="flex gap-2">
            <button className="btn btn-primary text-xs" disabled={pending} onClick={() => act("flag", { reason, notes })}>Flag review</button>
            <button className="btn text-xs" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
      {msg && <p className="text-xs text-rose-600">{msg}</p>}
    </div>
  );
}

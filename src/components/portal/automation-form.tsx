"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { AutomationSettings } from "@/lib/portal-ops";

const TONES = { warm: "Warm", formal: "Formal", friendly: "Friendly", concise: "Concise" } as const;

export function AutomationForm({ initial, locations, locationId, paused, canAct, color }: { initial: AutomationSettings; locations: { id: string; title: string }[]; locationId: string; paused: string | null; canAct: boolean; color: string }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [scope, setScope] = useState(locationId);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof AutomationSettings>(k: K, v: AutomationSettings[K]) => setS((o) => ({ ...o, [k]: v }));
  const disabled = !canAct || pending;
  const save = () => {
    if (s.autoReply && s.mode === "auto" && (s.high === "auto" || s.mid === "auto") && !window.confirm("Auto-publish will post replies publicly on Google without asking you first (1–2★ are never auto-published). Turn it on?")) return;
    start(async () => {
      const res = await fetch("/api/portal/automation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locationId: scope, settings: s }) });
      const j = await res.json().catch(() => ({}));
      setMsg({ ok: !!j.ok, text: j.ok ? `Saved for ${j.updated} location(s).` : j.error ?? "Failed" });
      router.refresh();
    });
  };
  const rule = (k: "high" | "mid", label: string) => (
    <div>
      <label className="label">{label}</label>
      <select className="input text-sm" disabled={disabled} value={s[k]} onChange={(e) => set(k, e.target.value as AutomationSettings["high"])}>
        <option value="auto">Auto-reply{s.mode === "draft" ? " (as draft in draft mode)" : ""}</option>
        <option value="draft">Draft for my approval</option>
        <option value="off">Don&apos;t reply automatically</option>
      </select>
    </div>
  );
  return (
    <div className="card space-y-4 p-4">
      {paused && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Automation is paused by TronX{paused !== "1" ? `: ${paused}` : ""}. You can still edit settings with auto-reply OFF; contact your account manager to resume.</p>}
      {locations.length > 1 && (
        <div>
          <label className="label">Apply to</label>
          <select className="input text-sm" disabled={disabled} value={scope} onChange={(e) => { setScope(e.target.value); router.push(`?loc=${e.target.value}`); }}>
            <option value="all">All {locations.length} locations</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
        </div>
      )}
      <label className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
        <span>
          <span className="font-medium">Auto-reply</span>
          <span className="block text-xs text-zinc-500">OFF by default. When ON, new reviews are handled by the rules below at each sync (daily 10:41 AM IST).</span>
        </span>
        <input type="checkbox" className="h-5 w-5" disabled={disabled || (!!paused && !s.autoReply)} checked={s.autoReply} onChange={(e) => set("autoReply", e.target.checked)} style={{ accentColor: color }} />
      </label>
      <div>
        <label className="label">Mode</label>
        <div className="grid gap-2 sm:grid-cols-2">
          {([["draft", "Generate drafts for my approval", "Nothing is posted until you approve it here."], ["auto", "Auto-publish to Google", "Matching 3–5★ reviews get a reply posted automatically."]] as const).map(([v, t, d]) => (
            <label key={v} className={`cursor-pointer rounded-lg border p-3 text-sm ${s.mode === v ? "" : "border-zinc-200 dark:border-zinc-700"}`} style={s.mode === v ? { borderColor: color } : undefined}>
              <input type="radio" name="mode" className="mr-2" disabled={disabled} checked={s.mode === v} onChange={() => set("mode", v)} style={{ accentColor: color }} />
              <b>{t}</b>
              <span className="block text-xs text-zinc-500">{d}</span>
            </label>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {rule("high", "4–5★ reviews")}
        {rule("mid", "3★ reviews")}
        <div>
          <label className="label">1–2★ reviews (never auto-published)</label>
          <select className="input text-sm" disabled={disabled} value={s.negative} onChange={(e) => set("negative", e.target.value as AutomationSettings["negative"])}>
            <option value="draft_flag">Draft &amp; flag for my approval</option>
            <option value="off">Leave for me to reply</option>
          </select>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Brand voice</label>
          <select className="input text-sm" disabled={disabled} value={s.tone} onChange={(e) => set("tone", e.target.value as AutomationSettings["tone"])}>
            {Object.entries(TONES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Sign-off</label>
          <input className="input text-sm" disabled={disabled} value={s.signOff} maxLength={80} onChange={(e) => set("signOff", e.target.value)} placeholder="Team Oktober" />
        </div>
      </div>
      <div>
        <label className="label">Custom instructions</label>
        <textarea className="input min-h-20 text-sm" disabled={disabled} value={s.customInstructions} maxLength={1000} onChange={(e) => set("customInstructions", e.target.value)} placeholder="e.g. Invite guests back for our weekend live music. Mention our head chef by name for food compliments." />
      </div>
      <div>
        <label className="label">Never mention (comma separated)</label>
        <input className="input text-sm" disabled={disabled} value={s.doNotMention} maxLength={500} onChange={(e) => set("doNotMention", e.target.value)} placeholder="discounts, refunds, competitor names" />
      </div>
      {canAct ? (
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn text-white" style={{ background: color, borderColor: color }} disabled={pending} onClick={save}>{pending ? "Saving…" : "Save automation settings"}</button>
          {msg && <span className={`text-sm ${msg.ok ? "text-emerald-600" : "text-rose-600"}`}>{msg.text}</span>}
        </div>
      ) : (
        <p className="text-xs text-zinc-500">Agency view (read-only). Adjust or pause automation from /admin.</p>
      )}
    </div>
  );
}

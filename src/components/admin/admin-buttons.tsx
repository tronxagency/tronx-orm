"use client";

import { useState, useTransition } from "react";
import { attachLocationsAction, importAllLocationsAction, refreshLocationsAction, resyncClientAction, syncNowAction } from "@/app/onboarding-actions";
import { LocationPicker, type PickerLocation } from "./location-picker";

function useRun() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return { pending, msg, run: (fn: () => Promise<{ ok: boolean; text: string }>) => start(async () => setMsg(await fn().catch((e) => ({ ok: false, text: String(e?.message ?? e) })))) };
}
function Msg({ msg }: { msg: { ok: boolean; text: string } | null }) {
  return msg ? <p className={`mt-1 text-xs ${msg.ok ? "text-emerald-600" : "text-rose-600"}`}>{msg.text}</p> : null;
}

export function SyncNowButton() {
  const { pending, msg, run } = useRun();
  return (
    <div>
      <button className="btn" disabled={pending} onClick={() => run(async () => {
        const r = await syncNowAction();
        return { ok: !r.errors.length, text: `Read ${r.reviews} reviews from ${r.locations} location(s)${r.remaining ? `, ${r.remaining} left for the next run` : ""}${r.errors.length ? ` · errors: ${r.errors.join(" · ")}` : ""}` };
      })}>{pending ? "Syncing…" : "Sync now"}</button>
      <Msg msg={msg} />
    </div>
  );
}

export function ImportAllButton({ unassigned }: { unassigned: number }) {
  const { pending, msg, run } = useRun();
  return (
    <div>
      <button className="btn" disabled={pending || !unassigned} onClick={() => {
        if (!confirm(`Create ${unassigned} client(s), one per unassigned GBP location? Auto-reply stays OFF and nothing is posted to Google.`)) return;
        run(async () => {
          const r = await importAllLocationsAction();
          return { ok: !r.errors.length, text: `Created ${r.created} client(s); first sync done for ${r.synced}${r.errors.length ? ` · errors: ${r.errors.join(" · ")}` : ""}` };
        });
      }}>{pending ? "Importing…" : `Import all locations (${unassigned})`}</button>
      <Msg msg={msg} />
    </div>
  );
}

export function RefreshLocationsButton({ connectionId }: { connectionId: string }) {
  const { pending, msg, run } = useRun();
  return (
    <div>
      <button className="btn px-2 py-1 text-xs" disabled={pending} onClick={() => run(async () => {
        const r = await refreshLocationsAction(connectionId);
        return r.ok ? { ok: true, text: `${r.count} location(s) found` } : { ok: false, text: r.error ?? "failed" };
      })}>{pending ? "Refreshing…" : "Refresh locations"}</button>
      <Msg msg={msg} />
    </div>
  );
}

export function ResyncClientButton({ clientId, small }: { clientId: string; small?: boolean }) {
  const { pending, msg, run } = useRun();
  return (
    <div className="inline-block">
      <button className={`btn ${small ? "px-2 py-1 text-xs" : ""}`} disabled={pending} onClick={() => run(async () => {
        const r = await resyncClientAction(clientId);
        return { ok: !r.errors.length, text: `${r.reviews} reviews read${r.errors.length ? ` · ${r.errors.join(" · ")}` : ""}` };
      })}>{pending ? "Syncing…" : "Re-sync"}</button>
      <Msg msg={msg} />
    </div>
  );
}

export function AttachLocations({ clientId, locations }: { clientId: string; locations: PickerLocation[] }) {
  const [sel, setSel] = useState<string[]>([]);
  const { pending, msg, run } = useRun();
  return (
    <div className="space-y-2">
      <LocationPicker locations={locations} selected={sel} onChange={setSel} allowAssignedTo={clientId} />
      <button className="btn btn-primary" disabled={pending || !sel.length} onClick={() => run(async () => {
        const r = await attachLocationsAction(clientId, sel);
        if (r.ok) setSel([]);
        return r.ok ? { ok: true, text: `Attached ${r.added} location(s) (auto-reply OFF)` } : { ok: false, text: r.error ?? "failed" };
      })}>{pending ? "Attaching…" : `Attach ${sel.length || ""} location(s)`}</button>
      <Msg msg={msg} />
    </div>
  );
}

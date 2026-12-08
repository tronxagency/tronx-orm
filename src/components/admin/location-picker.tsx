"use client";

import { useMemo, useState } from "react";

export interface PickerLocation {
  name: string;
  title: string;
  address?: string;
  accountName: string;
  accountDisplayName: string;
  googleEmail: string;
  placeId?: string;
  assignedTo?: { clientId: string; clientName: string };
}

/** Live GBP location list (from the connected Google accounts) with a search box. */
export function LocationPicker({ locations, selected, onChange, allowAssignedTo }: { locations: PickerLocation[]; selected: string[]; onChange: (v: string[]) => void; allowAssignedTo?: string }) {
  const [q, setQ] = useState("");
  const [showAssigned, setShowAssigned] = useState(false);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return locations.filter(
      (l) =>
        (showAssigned || !l.assignedTo || l.assignedTo.clientId === allowAssignedTo) &&
        (!n || [l.title, l.address, l.accountDisplayName, l.name, l.googleEmail].some((x) => x?.toLowerCase().includes(n))),
    );
  }, [locations, q, showAssigned, allowAssignedTo]);
  const toggle = (name: string) => onChange(selected.includes(name) ? selected.filter((x) => x !== name) : [...selected, name]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input className="input flex-1" placeholder={`Search ${locations.length} locations by name, address, account…`} value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-1 text-xs text-zinc-500">
          <input type="checkbox" checked={showAssigned} onChange={(e) => setShowAssigned(e.target.checked)} /> show already-assigned
        </label>
        <span className="text-xs text-zinc-500">{selected.length} selected</span>
      </div>
      <div className="max-h-80 overflow-y-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
        {list.map((l) => {
          const blocked = !!l.assignedTo && l.assignedTo.clientId !== allowAssignedTo;
          return (
            <label key={l.name} className={`flex cursor-pointer items-start gap-3 border-b border-zinc-100 px-3 py-2 text-sm last:border-0 dark:border-zinc-800 ${blocked ? "opacity-50" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/50"}`}>
              <input type="checkbox" className="mt-1" disabled={blocked} checked={selected.includes(l.name)} onChange={() => toggle(l.name)} />
              <span className="min-w-0">
                <span className="font-medium">{l.title}</span>
                {l.assignedTo && <span className="ml-2 text-xs text-amber-600">assigned to {l.assignedTo.clientName}</span>}
                <span className="block truncate text-xs text-zinc-500">{l.address || "no address"}</span>
                <span className="block text-[11px] text-zinc-400">
                  {l.accountDisplayName} · {l.accountName}/{l.name} · via {l.googleEmail}
                </span>
              </span>
            </label>
          );
        })}
        {!list.length && <p className="p-3 text-sm text-zinc-500">{locations.length ? "No matches." : "No locations yet — connect a Google account (or refresh its locations)."}</p>}
      </div>
    </div>
  );
}

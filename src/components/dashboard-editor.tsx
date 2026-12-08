"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { saveDashboardAction } from "@/app/actions";
import { KPI_METRICS, WIDGET_CATALOG, newWidgetId, type KpiMetric, type Widget, type WidgetType } from "@/lib/widgets";
import { RANGES } from "./filter-bar";

interface Config {
  name: string;
  description: string;
  clientIds: string[];
  locationIds: string[];
  rangeDays: number;
  widgets: Widget[];
}

function label(w: Widget) {
  if (w.type === "kpi") return `KPI · ${KPI_METRICS.find((m) => m.metric === w.metric)?.label ?? ""}`;
  return WIDGET_CATALOG.find((c) => c.type === w.type)?.label ?? w.type;
}

export function DashboardEditor({
  id,
  initial,
  clients,
}: {
  id: string;
  initial: Config;
  clients: { id: string; name: string; locations: { id: string; title: string }[] }[];
}) {
  const router = useRouter();
  const [cfg, setCfg] = useState<Config>(initial);
  const [addType, setAddType] = useState<WidgetType>("kpi");
  const [addMetric, setAddMetric] = useState<KpiMetric>("avgRating");
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  const set = (patch: Partial<Config>) => setCfg((c) => ({ ...c, ...patch }));
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const move = (i: number, dir: -1 | 1) => {
    const w = [...cfg.widgets];
    const j = i + dir;
    if (j < 0 || j >= w.length) return;
    [w[i], w[j]] = [w[j], w[i]];
    set({ widgets: w });
  };
  const visibleLocs = clients.filter((c) => !cfg.clientIds.length || cfg.clientIds.includes(c.id)).flatMap((c) => c.locations);

  const save = () =>
    start(async () => {
      try {
        setErr(null);
        await saveDashboardAction(id, { ...cfg, locationIds: cfg.locationIds.filter((l) => visibleLocs.some((v) => v.id === l)) });
        router.push(`/dashboards/${id}`);
        router.refresh();
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Save failed");
      }
    });

  return (
    <div className="card mb-6 space-y-5 border-brand-300 dark:border-brand-500/40">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label">Name</label>
          <input className="input" value={cfg.name} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div>
          <label className="label">Description</label>
          <input className="input" value={cfg.description} onChange={(e) => set({ description: e.target.value })} />
        </div>
        <div>
          <label className="label">Date range</label>
          <select className="input" value={cfg.rangeDays} onChange={(e) => set({ rangeDays: Number(e.target.value) })}>
            {RANGES.map((r) => (
              <option key={r.v} value={r.v}>
                {r.l}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <div className="label">Clients in scope (none selected = all)</div>
        <div className="flex flex-wrap gap-2">
          {clients.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 px-2 py-1 text-sm dark:border-zinc-700">
              <input type="checkbox" checked={cfg.clientIds.includes(c.id)} onChange={() => set({ clientIds: toggle(cfg.clientIds, c.id) })} />
              {c.name}
            </label>
          ))}
        </div>
      </div>
      <div>
        <div className="label">Locations (none selected = all locations of the clients above)</div>
        <div className="flex flex-wrap gap-2">
          {visibleLocs.map((l) => (
            <label key={l.id} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 px-2 py-1 text-sm dark:border-zinc-700">
              <input type="checkbox" checked={cfg.locationIds.includes(l.id)} onChange={() => set({ locationIds: toggle(cfg.locationIds, l.id) })} />
              {l.title}
            </label>
          ))}
        </div>
      </div>

      <div>
        <div className="label">Widgets (order = layout order)</div>
        <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {cfg.widgets.map((w, i) => (
            <li key={w.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="w-6 text-xs text-zinc-400">{i + 1}</span>
              <span className="flex-1">{label(w)}</span>
              <input
                className="input max-w-48 py-1 text-xs"
                placeholder="Custom title (optional)"
                value={w.title ?? ""}
                onChange={(e) => set({ widgets: cfg.widgets.map((x) => (x.id === w.id ? { ...x, title: e.target.value || undefined } : x)) })}
              />
              <button className="btn px-2" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                <ArrowUp size={14} />
              </button>
              <button className="btn px-2" onClick={() => move(i, 1)} disabled={i === cfg.widgets.length - 1} aria-label="Move down">
                <ArrowDown size={14} />
              </button>
              <button className="btn px-2 text-rose-600" onClick={() => set({ widgets: cfg.widgets.filter((x) => x.id !== w.id) })} aria-label="Remove">
                <Trash2 size={14} />
              </button>
            </li>
          ))}
          {!cfg.widgets.length && <li className="px-3 py-3 text-sm text-zinc-500">No widgets yet.</li>}
        </ul>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <select className="input max-w-52" value={addType} onChange={(e) => setAddType(e.target.value as WidgetType)}>
            {WIDGET_CATALOG.map((c) => (
              <option key={c.type} value={c.type}>
                {c.label}
              </option>
            ))}
          </select>
          {addType === "kpi" && (
            <select className="input max-w-52" value={addMetric} onChange={(e) => setAddMetric(e.target.value as KpiMetric)}>
              {KPI_METRICS.map((m) => (
                <option key={m.metric} value={m.metric}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
          <button
            className="btn"
            onClick={() => set({ widgets: [...cfg.widgets, { id: newWidgetId(), type: addType, ...(addType === "kpi" ? { metric: addMetric } : {}) }] })}
          >
            <Plus size={15} /> Add widget
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button className="btn btn-primary" onClick={save} disabled={pending || !cfg.name.trim()}>
          {pending ? "Saving…" : "Save dashboard"}
        </button>
        <button className="btn" onClick={() => router.push(`/dashboards/${id}`)} disabled={pending}>
          Cancel
        </button>
        {err && <span className="text-sm text-rose-600">{err}</span>}
      </div>
    </div>
  );
}

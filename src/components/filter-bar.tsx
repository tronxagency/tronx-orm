import type { Client, Location } from "@/generated/prisma/client";

export const RANGES = [
  { v: 7, l: "Last 7 days" },
  { v: 30, l: "Last 30 days" },
  { v: 90, l: "Last 90 days" },
  { v: 180, l: "Last 6 months" },
  { v: 365, l: "Last 12 months" },
  { v: 0, l: "All time" },
];

export function FilterBar({
  clients,
  params,
  extra,
  showLocation = true,
}: {
  clients: (Client & { locations: Location[] })[];
  params: Record<string, string | undefined>;
  extra?: React.ReactNode;
  showLocation?: boolean;
}) {
  const locs = clients.filter((c) => !params.client || c.id === params.client).flatMap((c) => c.locations);
  return (
    <form method="get" className="card mb-6 flex flex-wrap items-end gap-3 p-4">
      <div className="min-w-40 flex-1">
        <label className="label">Client</label>
        <select name="client" defaultValue={params.client ?? ""} className="input">
          <option value="">All clients</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      {showLocation && (
        <div className="min-w-40 flex-1">
          <label className="label">Location</label>
          <select name="location" defaultValue={params.location ?? ""} className="input">
            <option value="">All locations</option>
            {locs.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="min-w-36">
        <label className="label">Date range</label>
        <select name="range" defaultValue={params.range ?? "30"} className="input">
          {RANGES.map((r) => (
            <option key={r.v} value={r.v}>
              {r.l}
            </option>
          ))}
        </select>
      </div>
      {extra}
      <button className="btn btn-primary">Apply</button>
    </form>
  );
}

export function str(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v || undefined;
}

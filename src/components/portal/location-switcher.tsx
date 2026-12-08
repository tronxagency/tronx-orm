"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function LocationSwitcher({ locations, value }: { locations: { id: string; title: string; address: string | null }[]; value: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  if (locations.length < 2) return null;
  return (
    <select
      aria-label="Location"
      className="input max-w-full py-1.5 text-sm sm:max-w-xs"
      value={value}
      onChange={(e) => {
        const p = new URLSearchParams(params.toString());
        if (e.target.value) p.set("loc", e.target.value);
        else p.delete("loc");
        router.push(`${pathname}${p.size ? `?${p}` : ""}`);
      }}
    >
      <option value="">All locations ({locations.length})</option>
      {locations.map((l) => (
        <option key={l.id} value={l.id}>
          {l.title}
          {l.address ? ` · ${l.address.split(",").slice(-3, -1).join(",").trim()}` : ""}
        </option>
      ))}
    </select>
  );
}

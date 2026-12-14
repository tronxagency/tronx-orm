import { PortalShell } from "@/components/portal/portal-shell";
import { db } from "@/lib/db";
import { requirePortal } from "@/lib/portal";
import { negativeCounts } from "@/lib/portal-reviews";
import { rankingData } from "@/lib/rankings";
import { rankKeywords } from "@/lib/places";
import { fmtDate } from "@/lib/utils";

export const metadata = { title: "Rankings & Competitors" };

const rankCls = (r: number | null) => (r == null ? "text-zinc-400" : r <= 3 ? "text-emerald-600 dark:text-emerald-400" : r <= 10 ? "text-amber-600" : "text-rose-600");

export default async function PortalRankings({ params, searchParams }: PageProps<"/p/[slug]/rankings">) {
  const { slug } = await params;
  const sp = await searchParams;
  const access = await requirePortal(slug, "/rankings");
  const { client } = access;
  const locations = await db.location.findMany({ where: { clientId: client.id }, orderBy: { title: "asc" }, select: { id: true, title: true, address: true, primaryCategoryName: true, rankKeywords: true, googleAvgRating: true, googleTotalReviews: true } });
  const loc = typeof sp.loc === "string" ? locations.find((l) => l.id === sp.loc) ?? null : null;
  const shown = loc ? [loc] : locations;
  const data = await rankingData(shown.map((l) => l.id));
  const neg = await negativeCounts(client.id);
  const title = (id: string) => locations.find((l) => l.id === id)?.title ?? "";
  const multi = shown.length > 1;

  return (
    <PortalShell access={access} tab="rankings" locations={locations} loc={loc?.id} alerts={neg.unreplied}>
      <div>
        <h2 className="text-xl font-semibold">Rankings &amp; Competitors</h2>
        <p className="text-sm text-zinc-500">Where you show up on Google Maps for the searches that matter, how you compare with the businesses around you, and whether AI assistants recommend you. Refreshed weekly.</p>
      </div>

      {!data.hasData && (
        <section className="card space-y-2 p-4 text-sm">
          <p className="font-medium">Tracking is being set up</p>
          <p className="text-zinc-500">TronX is connecting live Google Maps ranking data for your business. Your first rankings and competitor comparison appear here after the first weekly check. We only show real Google data, never estimates.</p>
          <p className="text-zinc-500">Searches we will track{multi ? " (first location)" : ""}:</p>
          <div className="flex flex-wrap gap-1.5">
            {rankKeywords({ category: client.category, primaryCategoryName: shown[0]?.primaryCategoryName, address: shown[0]?.address, custom: shown[0]?.rankKeywords }).map((k) => <span key={k} className="badge bg-zinc-100 dark:bg-zinc-800">{k}</span>)}
          </div>
        </section>
      )}

      {data.rankRows.length > 0 && (
        <section className="card overflow-x-auto p-4">
          <h3 className="mb-1 font-semibold">Google Maps ranking</h3>
          <p className="mb-2 text-xs text-zinc-500">Your position in Google&apos;s local results for each search, near your location. “Not in top 20” means you didn&apos;t appear in the first 20 results.</p>
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-left text-xs text-zinc-500"><tr>{multi && <th className="py-1">Location</th>}<th className="py-1">Search</th><th>Position</th><th>Change</th><th>History (oldest → newest)</th><th>Checked</th></tr></thead>
            <tbody>
              {data.rankRows.map((r) => {
                const d = r.rank != null && r.prevRank != null ? r.prevRank - r.rank : null;
                return (
                  <tr key={`${r.locationId}|${r.keyword}`} className="border-t border-zinc-100 dark:border-zinc-800">
                    {multi && <td className="py-1.5 pr-2 text-xs">{title(r.locationId)}</td>}
                    <td className="py-1.5 pr-2">{r.keyword}</td>
                    <td className={`font-semibold tabular-nums ${rankCls(r.rank)}`}>{r.rank != null ? `#${r.rank}` : "Not in top 20"}</td>
                    <td className="text-xs tabular-nums">{d == null ? "—" : d > 0 ? <span className="text-emerald-600">▲ {d}</span> : d < 0 ? <span className="text-rose-600">▼ {-d}</span> : "same"}</td>
                    <td className="text-xs tabular-nums text-zinc-500">{r.history.slice(-8).map((h) => (h.rank != null ? h.rank : "–")).join(" → ")}</td>
                    <td className="text-xs text-zinc-500">{fmtDate(r.checkedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {data.competitors.length > 0 && (
        <section className="card overflow-x-auto p-4">
          <h3 className="mb-1 font-semibold">You vs nearby competitors</h3>
          <p className="mb-2 text-xs text-zinc-500">Top same-category businesses near you on Google Maps. Review velocity = new Google reviews per month since tracking started.</p>
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs text-zinc-500"><tr>{multi && <th className="py-1">Your location</th>}<th className="py-1">Business</th><th>Rating</th><th>Reviews</th><th>Reviews / month</th><th>Distance</th><th>Search position</th></tr></thead>
            <tbody>
              {data.competitors.map((c) => (
                <tr key={`${c.locationId}|${c.placeId}`} className={`border-t border-zinc-100 dark:border-zinc-800 ${c.isSelf ? "font-semibold" : ""}`} style={c.isSelf ? { background: `${client.color}14` } : undefined}>
                  {multi && <td className="py-1.5 pr-2 text-xs font-normal">{title(c.locationId)}</td>}
                  <td className="py-1.5 pr-2">{c.isSelf ? `You · ${c.name}` : c.name}</td>
                  <td className="tabular-nums">{c.rating?.toFixed(1) ?? "—"}</td>
                  <td className="tabular-nums">{c.reviewCount?.toLocaleString("en-IN") ?? "—"}</td>
                  <td className="tabular-nums">{c.velocity != null ? `+${c.velocity}` : <span className="text-xs font-normal text-zinc-400">from {fmtDate(c.trackedSince)}</span>}</td>
                  <td className="tabular-nums text-xs">{c.isSelf ? "—" : c.distanceM != null ? (c.distanceM >= 1000 ? `${(c.distanceM / 1000).toFixed(1)} km` : `${c.distanceM} m`) : "—"}</td>
                  <td className="tabular-nums text-xs">{c.position ? `#${c.position}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="card p-4">
        <h3 className="mb-1 font-semibold">AI search visibility</h3>
        <p className="mb-2 text-xs text-zinc-500">Do AI assistants recommend you when someone asks for the best places near you?</p>
        {data.ai.length === 0 ? (
          <p className="text-sm text-zinc-500">Not tracked yet. TronX will switch this on once an AI provider is connected; you&apos;ll see each weekly check here.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {data.ai.slice(-10).reverse().map((a) => (
              <li key={a.id} className="flex flex-wrap gap-x-2">
                <span className="text-xs text-zinc-500">{fmtDate(a.checkedAt)}{multi ? ` · ${title(a.locationId)}` : ""}</span>
                <span>{a.mentioned ? <b className="text-emerald-600">Mentioned{a.position ? ` at #${a.position}` : ""}</b> : <b className="text-rose-600">Not mentioned</b>}</span>
                <span className="text-xs text-zinc-500">for “{a.prompt.replace(/^What are the best /, "best ").replace(/\?.*$/, "")}” ({a.provider})</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-[11px] text-zinc-400">Current Google rating{shown.length > 1 ? "s" : ""}: {shown.map((l) => `${multi ? `${l.title} ` : ""}${l.googleAvgRating != null ? l.googleAvgRating.toFixed(1) : "—"}★ (${l.googleTotalReviews?.toLocaleString("en-IN") ?? "—"} reviews)`).join(" · ")}</p>
    </PortalShell>
  );
}

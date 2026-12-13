import { InsightsView } from "@/components/portal/insights-view";
import { PortalShell } from "@/components/portal/portal-shell";
import { computeInsights } from "@/lib/insights";
import { requirePortal } from "@/lib/portal";
import { negativeCounts } from "@/lib/portal-reviews";

export const metadata = { title: "Insights" };

export default async function PortalInsights({ params, searchParams }: PageProps<"/p/[slug]/insights">) {
  const { slug } = await params;
  const sp = await searchParams;
  const access = await requirePortal(slug, "/insights");
  const { client } = access;
  const ins = await computeInsights(client.id, client.category, typeof sp.loc === "string" ? sp.loc : null);
  const neg = await negativeCounts(client.id);
  return (
    <PortalShell access={access} tab="insights" locations={ins.locations} loc={ins.location?.id} alerts={neg.unreplied}>
      <div>
        <h2 className="text-xl font-semibold">Insights: where you&apos;re lacking</h2>
        <p className="text-sm text-zinc-500">
          Worked out from what your guests actually wrote in Google reviews over the last 90 days{ins.location ? ` at ${ins.location.title}` : ins.locations.length > 1 ? ` across ${ins.locations.length} locations` : ""}. Updated every time new reviews sync.
        </p>
      </div>
      <InsightsView ins={ins} color={client.color} />
    </PortalShell>
  );
}

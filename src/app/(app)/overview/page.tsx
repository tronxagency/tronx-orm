import { FilterBar, str } from "@/components/filter-bar";
import { PageHeader } from "@/components/ui";
import { WidgetGrid } from "@/components/widget-view";
import { computeAnalytics } from "@/lib/analytics";
import { db } from "@/lib/db";
import { loadReviews } from "@/lib/queries";
import { clientScope, requireUser, visibleClients } from "@/lib/session";
import { fmtDate } from "@/lib/utils";
import { defaultWidgets } from "@/lib/widgets";

export const metadata = { title: "Overview" };

export default async function Overview({ searchParams }: PageProps<"/overview">) {
  const sp = await searchParams;
  const params = { client: str(sp.client), location: str(sp.location), range: str(sp.range) ?? "30" };
  const user = await requireUser();
  const clients = await visibleClients(user);
  const rangeDays = Number(params.range);
  const reviews = await loadReviews(user, {
    clientIds: params.client ? [params.client] : [],
    locationIds: params.location ? [params.location] : [],
    rangeDays,
  });
  const a = computeAnalytics(reviews, rangeDays || 365);
  const unreplied = reviews.filter((r) => r.replyStatus !== "POSTED");
  const activity = await db.activity.findMany({
    where: user.role === "CLIENT" ? { clientId: user.clientId } : { agencyId: user.agencyId, client: clientScope(user) },
    orderBy: { createdAt: "desc" },
    take: 8,
  });
  return (
    <>
      <PageHeader title="Overview" subtitle={`${clients.length} clients · ${clients.reduce((s, c) => s + c.locations.length, 0)} locations`} />
      <FilterBar clients={clients} params={params} />
      <WidgetGrid widgets={defaultWidgets()} a={a} unreplied={unreplied} readOnly={user.role === "CLIENT"} />
      <div className="card mt-6">
        <h3 className="mb-3 text-sm font-semibold">Recent activity</h3>
        <ul className="space-y-2 text-sm">
          {activity.map((x) => (
            <li key={x.id} className="flex justify-between gap-4">
              <span>{x.message}</span>
              <span className="shrink-0 text-xs text-zinc-500">{fmtDate(x.createdAt, true)} IST</span>
            </li>
          ))}
          {!activity.length && <li className="text-zinc-500">No activity yet.</li>}
        </ul>
      </div>
    </>
  );
}

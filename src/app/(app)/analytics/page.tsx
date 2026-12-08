import { FilterBar, str } from "@/components/filter-bar";
import { PageHeader } from "@/components/ui";
import { WidgetGrid } from "@/components/widget-view";
import { computeAnalytics } from "@/lib/analytics";
import { loadReviews } from "@/lib/queries";
import { requireUser, visibleClients } from "@/lib/session";
import { newWidgetId, type Widget } from "@/lib/widgets";

export const metadata = { title: "Analytics" };

const W = (type: Widget["type"], metric?: Widget["metric"]): Widget => ({ id: newWidgetId(), type, metric });

export default async function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  const sp = await searchParams;
  const params = { client: str(sp.client), location: str(sp.location), range: str(sp.range) ?? "90" };
  const user = await requireUser();
  const clients = await visibleClients(user);
  const rangeDays = Number(params.range);
  const reviews = await loadReviews(user, {
    clientIds: params.client ? [params.client] : [],
    locationIds: params.location ? [params.location] : [],
    rangeDays,
  });
  const a = computeAnalytics(reviews, rangeDays || 365);
  const widgets = [
    W("kpi", "avgRating"),
    W("kpi", "total"),
    W("kpi", "responseRate"),
    W("kpi", "avgResponseHours"),
    W("kpi", "positivePct"),
    W("kpi", "unreplied"),
    W("kpi", "pendingApproval"),
    W("kpi", "suspected"),
    W("rating_trend"),
    W("sentiment_trend"),
    W("volume_chart"),
    W("distribution"),
    W("keyword_cloud"),
    W("client_leaderboard"),
    W("location_table"),
  ];
  return (
    <>
      <PageHeader title="Analytics" subtitle="Agency-wide, per client or per location." />
      <FilterBar clients={clients} params={params} />
      <WidgetGrid widgets={widgets} a={a} unreplied={[]} readOnly={user.role === "CLIENT"} />
    </>
  );
}

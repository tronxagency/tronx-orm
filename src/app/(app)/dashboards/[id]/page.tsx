import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { DashboardEditor } from "@/components/dashboard-editor";
import { Empty, PageHeader } from "@/components/ui";
import { WidgetGrid } from "@/components/widget-view";
import { computeAnalytics } from "@/lib/analytics";
import { db } from "@/lib/db";
import { loadReviews } from "@/lib/queries";
import { requireUser, visibleClients } from "@/lib/session";
import { parseJsonArray } from "@/lib/utils";
import type { Widget } from "@/lib/widgets";

export default async function DashboardPage({ params, searchParams }: PageProps<"/dashboards/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser();
  const d = await db.dashboard.findFirst({ where: { id, userId: user.id } });
  if (!d) notFound();
  const clients = await visibleClients(user);
  const clientIds = parseJsonArray(d.clientIds);
  const locationIds = parseJsonArray(d.locationIds);
  const widgets = parseJsonArray<Widget>(d.widgets);
  const reviews = await loadReviews(user, { clientIds, locationIds, rangeDays: d.rangeDays });
  const a = computeAnalytics(reviews, d.rangeDays || 365);
  const editing = sp.edit === "1";
  const scopeLabel = clientIds.length ? clients.filter((c) => clientIds.includes(c.id)).map((c) => c.name).join(", ") : "All clients";

  return (
    <>
      <PageHeader
        title={d.name}
        subtitle={`${d.description ? d.description + " · " : ""}${scopeLabel} · ${d.rangeDays ? `last ${d.rangeDays} days` : "all time"}`}
        actions={
          !editing && (
            <>
              <Link className="btn" href="/dashboards">
                All dashboards
              </Link>
              <Link className="btn btn-primary" href={`/dashboards/${d.id}?edit=1`}>
                <Pencil size={15} /> Edit
              </Link>
            </>
          )
        }
      />
      {editing && (
        <DashboardEditor
          id={d.id}
          initial={{ name: d.name, description: d.description ?? "", clientIds, locationIds, rangeDays: d.rangeDays, widgets }}
          clients={clients.map((c) => ({ id: c.id, name: c.name, locations: c.locations.map((l) => ({ id: l.id, title: l.title })) }))}
        />
      )}
      {widgets.length ? (
        <WidgetGrid widgets={widgets} a={a} unreplied={reviews.filter((r) => r.replyStatus !== "POSTED")} recent={reviews.slice(0, 8)} readOnly={user.role === "CLIENT"} />
      ) : (
        <Empty>This dashboard has no widgets yet. Click Edit to add some.</Empty>
      )}
    </>
  );
}

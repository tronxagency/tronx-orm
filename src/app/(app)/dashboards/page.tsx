import Link from "next/link";
import { Copy, LayoutDashboard, Trash2 } from "lucide-react";
import { Empty, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { clientScope, requireUser } from "@/lib/session";
import { fmtDate, parseJsonArray } from "@/lib/utils";
import { createDashboardAction, deleteDashboardAction, duplicateDashboardAction } from "../../actions";

export const metadata = { title: "Dashboards" };

export default async function Dashboards() {
  const user = await requireUser();
  const [dashboards, clients] = await Promise.all([
    db.dashboard.findMany({ where: { userId: user.id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    db.client.findMany({ where: clientScope(user), select: { id: true, name: true } }),
  ]);
  return (
    <>
      <PageHeader title="Dashboards" subtitle="Build as many custom dashboards as you need — per client, per group, or agency-wide." />
      <form action={createDashboardAction} className="card mb-6 flex flex-wrap items-end gap-3 p-4">
        <div className="min-w-56 flex-1">
          <label className="label">New dashboard name</label>
          <input name="name" className="input" placeholder="e.g. Jubilee Hills outlets" required />
        </div>
        <div className="min-w-44">
          <label className="label">Start from</label>
          <select name="template" className="input" defaultValue="default">
            <option value="default">Standard (10 widgets)</option>
            <option value="reputation">Reputation &amp; sentiment</option>
            <option value="blank">Blank</option>
          </select>
        </div>
        <button className="btn btn-primary">Create dashboard</button>
      </form>
      {dashboards.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {dashboards.map((d) => {
            const scope = parseJsonArray(d.clientIds);
            const names = clients.filter((c) => scope.includes(c.id)).map((c) => c.name);
            return (
              <div key={d.id} className="card flex flex-col gap-3">
                <Link href={`/dashboards/${d.id}`} className="group flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                    <LayoutDashboard size={18} />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-semibold group-hover:underline">{d.name}</h3>
                    <p className="line-clamp-2 text-sm text-zinc-500">{d.description ?? (names.length ? names.join(", ") : "All clients")}</p>
                  </div>
                </Link>
                <div className="text-xs text-zinc-500">
                  {parseJsonArray(d.widgets).length} widgets · {d.rangeDays ? `last ${d.rangeDays} days` : "all time"} · updated {fmtDate(d.updatedAt)}
                </div>
                <div className="mt-auto flex gap-2">
                  <Link className="btn" href={`/dashboards/${d.id}?edit=1`}>
                    Edit
                  </Link>
                  <form action={duplicateDashboardAction.bind(null, d.id)}>
                    <button className="btn" title="Duplicate">
                      <Copy size={15} /> Duplicate
                    </button>
                  </form>
                  <form action={deleteDashboardAction.bind(null, d.id)} className="ml-auto">
                    <button className="btn text-rose-600" title="Delete">
                      <Trash2 size={15} />
                    </button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Empty>No dashboards yet — create your first one above.</Empty>
      )}
    </>
  );
}

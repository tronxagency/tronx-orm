import { DemoBadge, Empty, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { canEdit, clientScope, requireUser } from "@/lib/session";
import { addCompetitorAction, deleteCompetitorAction } from "../../actions";

export const metadata = { title: "Competitors" };

export default async function Competitors() {
  const user = await requireUser();
  const clients = await db.client.findMany({
    where: clientScope(user),
    orderBy: { name: "asc" },
    include: { competitors: { orderBy: { name: "asc" } }, locations: { include: { reviews: { select: { rating: true } } } } },
  });
  const editor = canEdit(user);
  return (
    <>
      <PageHeader title="Competitor tracking" subtitle="Manual tracker for now — automatic competitor sync (Places API) is on the roadmap." />
      {editor && (
        <form action={addCompetitorAction} className="card mb-6 flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-44">
            <label className="label">Client</label>
            <select name="clientId" className="input" required>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-44 flex-1">
            <label className="label">Competitor</label>
            <input name="name" className="input" required />
          </div>
          <div className="w-24">
            <label className="label">Rating</label>
            <input name="rating" type="number" step="0.1" min="1" max="5" className="input" />
          </div>
          <div className="w-28">
            <label className="label">Reviews</label>
            <input name="reviewCount" type="number" min="0" className="input" />
          </div>
          <div className="min-w-44 flex-1">
            <label className="label">Google Maps URL</label>
            <input name="mapsUrl" type="url" className="input" />
          </div>
          <button className="btn btn-primary">Add</button>
        </form>
      )}
      <div className="space-y-4">
        {clients.map((c) => {
          const rs = c.locations.flatMap((l) => l.reviews);
          const avg = rs.length ? rs.reduce((s, r) => s + r.rating, 0) / rs.length : null;
          return (
            <div key={c.id} className="card">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="font-semibold">{c.name}</h3>
                <span className="text-sm text-zinc-500">
                  You: {avg ? avg.toFixed(2) : "—"} ★ · {rs.length} reviews
                </span>
              </div>
              {c.competitors.length ? (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Competitor</th>
                      <th>Rating</th>
                      <th>Reviews</th>
                      <th>Gap</th>
                      <th>Notes</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {c.competitors.map((x) => (
                      <tr key={x.id}>
                        <td>
                          {x.mapsUrl ? <a href={x.mapsUrl} className="hover:underline" target="_blank" rel="noreferrer">{x.name}</a> : x.name} <DemoBadge show={x.isDemo} />
                        </td>
                        <td className="tabular-nums">{x.rating ?? "—"}</td>
                        <td className="tabular-nums">{x.reviewCount ?? "—"}</td>
                        <td className="tabular-nums">{avg && x.rating ? (avg - x.rating > 0 ? "+" : "") + (avg - x.rating).toFixed(2) : "—"}</td>
                        <td className="text-xs text-zinc-500">{x.notes}</td>
                        <td>
                          {editor && (
                            <form action={deleteCompetitorAction.bind(null, x.id)}>
                              <button className="text-xs text-rose-600 hover:underline">Remove</button>
                            </form>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <Empty>No competitors tracked.</Empty>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

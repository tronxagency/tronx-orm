import Link from "next/link";
import { PageHeader, Stars } from "@/components/ui";
import { db } from "@/lib/db";
import { canEdit, clientScope, requireUser } from "@/lib/session";

export const metadata = { title: "Clients" };

export default async function Clients() {
  const user = await requireUser();
  const clients = await db.client.findMany({
    where: clientScope(user),
    orderBy: { name: "asc" },
    include: { locations: { include: { reviews: { select: { rating: true, replyStatus: true } } } } },
  });
  return (
    <>
      <PageHeader title="Clients" subtitle="Each client is a workspace with its own Google Business Profile locations, rules and reports." />
      {canEdit(user) && !user.viewingAs && (
        <div className="mb-6 flex gap-2">
          <Link href="/admin/onboard" className="btn btn-primary">Onboard new client</Link>
          <Link href="/admin" className="btn">Admin panel</Link>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {clients.map((c) => {
          const reviews = c.locations.flatMap((l) => l.reviews);
          const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
          const open = reviews.filter((r) => r.replyStatus !== "POSTED").length;
          return (
            <Link key={c.id} href={`/clients/${c.id}`} className="card block transition hover:border-brand-400">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ background: c.color }} />
                  <h3 className="font-semibold">{c.name}</h3>
                </div>
              </div>
              <p className="mt-1 text-sm text-zinc-500">
                {[c.industry, c.city].filter(Boolean).join(" · ") || "—"}
              </p>
              <div className="mt-4 flex items-center gap-2">
                <Stars rating={Math.round(avg)} />
                <span className="text-sm tabular-nums">{avg ? avg.toFixed(2) : "—"}</span>
              </div>
              <div className="mt-2 text-xs text-zinc-500">
                {c.locations.length} location{c.locations.length === 1 ? "" : "s"} · {reviews.length} reviews · {open} unreplied{c.status === "DISABLED" ? " · disabled" : ""}
              </div>
            </Link>
          );
        })}
      </div>
    </>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { DemoBadge, Empty, PageHeader, Stars } from "@/components/ui";
import { FlagButtons } from "@/components/flag-buttons";
import { db } from "@/lib/db";
import { canEdit, clientScope, requireUser } from "@/lib/session";
import { fmtDate } from "@/lib/utils";

export const metadata = { title: "Suspected fakes" };

export default async function Flags({ searchParams }: PageProps<"/flags">) {
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "SUSPECTED";
  const user = await requireUser();
  if (user.role === "CLIENT") redirect("/overview");
  const reviews = await db.review.findMany({
    where: { flagStatus: status, location: { client: clientScope(user) } },
    orderBy: [{ fakeScore: "desc" }, { createTime: "desc" }],
    include: { location: { include: { client: true } } },
    take: 200,
  });
  return (
    <>
      <PageHeader
        title="Suspected fake reviews"
        subtitle="Heuristic flags only (no text + 1-review profile, bursts, links, competitor promotion…). Never 4–5★. Report clear policy violations manually in Google Business Profile, then mark them reported here."
        actions={
          <div className="flex gap-1">
            {["SUSPECTED", "REPORTED", "DISMISSED"].map((s) => (
              <Link key={s} href={`/flags?status=${s}`} className={`btn ${status === s ? "btn-primary" : ""}`}>
                {s.toLowerCase()}
              </Link>
            ))}
          </div>
        }
      />
      {reviews.length ? (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th>Reviewer</th>
                <th>Rating</th>
                <th>Location</th>
                <th>Comment</th>
                <th>Score</th>
                <th>Signals</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {reviews.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="font-medium">{r.reviewerName}</div>
                    <div className="text-xs text-zinc-500">{fmtDate(r.createTime)}</div>
                    <DemoBadge show={r.isDemo} />
                  </td>
                  <td>
                    <Stars rating={r.rating} size={12} />
                  </td>
                  <td className="text-xs">{r.location.title}</td>
                  <td className="max-w-64 text-xs">{r.comment ?? <em className="text-zinc-400">none</em>}</td>
                  <td className="font-semibold tabular-nums">{r.fakeScore}</td>
                  <td className="max-w-64 text-xs text-zinc-500">{r.fakeReasons}</td>
                  <td>{canEdit(user) && <FlagButtons reviewId={r.id} status={r.flagStatus} mapsUri={r.location.mapsUri} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>Nothing here.</Empty>
      )}
    </>
  );
}

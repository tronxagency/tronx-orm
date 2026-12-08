import { notFound } from "next/navigation";
import { ReportView } from "@/components/report-view";
import { db } from "@/lib/db";
import { clientReport } from "@/lib/report";

export const metadata = { title: "Client report", robots: { index: false, follow: false } };

/** Public, read-only client report (last 90 days). No login required. */
export default async function SharedReport({ params, searchParams }: PageProps<"/r/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const client = await db.client.findUnique({ where: { shareToken: token } });
  if (!client || !client.shareEnabled) notFound();
  const days = [30, 90, 180, 365].includes(Number(sp.days)) ? Number(sp.days) : 90;
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  const data = await clientReport(client.id, from, to);
  return (
    <main className="mx-auto max-w-5xl p-6">
      <div className="no-print mb-4 flex justify-end gap-1 text-sm">
        {[30, 90, 180, 365].map((d) => (
          <a key={d} href={`?days=${d}`} className={`btn ${d === days ? "btn-primary" : ""}`}>
            {d}d
          </a>
        ))}
      </div>
      <ReportView data={data} periodLabel={`Last ${days} days`} />
    </main>
  );
}

import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { ReportView } from "@/components/report-view";
import { db } from "@/lib/db";
import { clientReport, monthBounds } from "@/lib/report";
import { clientScope, requireUser } from "@/lib/session";

export const metadata = { title: "Printable report" };

export default async function PrintReport({ searchParams }: PageProps<"/reports/print">) {
  const sp = await searchParams;
  const user = await requireUser();
  const clientId = String(sp.client ?? "");
  const month = String(sp.month ?? new Date().toISOString().slice(0, 7));
  const client = await db.client.findFirst({ where: { AND: [{ id: clientId }, clientScope(user)] } });
  if (!client) notFound();
  const { from, to } = monthBounds(month);
  const data = await clientReport(client.id, from, to);
  const label = new Date(`${month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  return (
    <main className="mx-auto max-w-5xl p-6">
      <div className="no-print mb-4 flex justify-end">
        <PrintButton />
      </div>
      <ReportView data={data} periodLabel={label} />
    </main>
  );
}

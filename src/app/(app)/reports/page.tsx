import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { clientScope, requireUser } from "@/lib/session";
import { db } from "@/lib/db";

export const metadata = { title: "Reports" };

function lastMonths(n: number) {
  const out: string[] = [];
  const d = new Date();
  for (let i = 0; i < n; i++) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export default async function Reports() {
  const user = await requireUser();
  const clients = await db.client.findMany({ where: clientScope(user), orderBy: { name: "asc" } });
  const months = lastMonths(12);
  return (
    <>
      <PageHeader title="Monthly reports" subtitle="Export a client's monthly review report as CSV, or open the printable version and save it as PDF." />
      <form className="card mb-6 flex flex-wrap items-end gap-3 p-4" action="/api/reports/export" method="get">
        <div className="min-w-48">
          <label className="label">Client</label>
          <select name="client" className="input">
            {user.role !== "CLIENT" && <option value="all">All clients (summary)</option>}
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Month</label>
          <select name="month" className="input">
            {months.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
        <button className="btn btn-primary">Download CSV</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Client</th>
              {months.slice(0, 3).map((m) => (
                <th key={m}>{m}</th>
              ))}
              <th>Share link</th>
            </tr>
          </thead>
          <tbody>
            {clients.map((c) => (
              <tr key={c.id}>
                <td className="font-medium">{c.name}</td>
                {months.slice(0, 3).map((m) => (
                  <td key={m} className="space-x-2 text-xs">
                    <a className="text-brand-600 hover:underline" href={`/api/reports/export?client=${c.id}&month=${m}`}>
                      CSV
                    </a>
                    <Link className="text-brand-600 hover:underline" href={`/reports/print?client=${c.id}&month=${m}`}>
                      PDF
                    </Link>
                  </td>
                ))}
                <td className="text-xs">
                  {c.shareEnabled ? (
                    <Link className="text-brand-600 hover:underline" href={`/r/${c.shareToken}`} target="_blank">
                      Open
                    </Link>
                  ) : (
                    "off"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

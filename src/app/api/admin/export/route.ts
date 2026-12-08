import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { buildClientsExport } from "@/lib/export-clients";
import { canEdit, realUser } from "@/lib/session";

export const maxDuration = 120;

/** POST (form) → XLSX of all clients & logins. Owner/manager only; same-origin only. */
export async function POST(req: NextRequest) {
  const user = await realUser();
  if (!user || !canEdit(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const form = await req.formData();
  const opts = { createMissing: form.get("createMissing") === "on", resetAll: form.get("resetAll") === "on" };
  const buf = await buildClientsExport(user.agencyId, opts);
  await db.activity.create({
    data: { agencyId: user.agencyId, type: "EXPORT", message: `Clients & logins exported by ${user.email}${opts.createMissing ? " (created missing logins)" : ""}${opts.resetAll ? " (reset all passwords)" : ""}` },
  });
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="TronX-ORM-clients-logins-${date}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}

import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { clientReport, monthBounds, toCsv } from "@/lib/report";
import { clientScope, currentUser } from "@/lib/session";

/** Monthly CSV export. ?client=<id>|all&month=YYYY-MM */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const clientParam = req.nextUrl.searchParams.get("client") ?? "all";
  const month = req.nextUrl.searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
  let from: Date, to: Date;
  try {
    ({ from, to } = monthBounds(month));
  } catch {
    return NextResponse.json({ error: "month must be YYYY-MM" }, { status: 400 });
  }

  let csv: string;
  let name: string;
  if (clientParam === "all") {
    if (user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const clients = await db.client.findMany({ where: clientScope(user), orderBy: { name: "asc" } });
    const rows: unknown[][] = [["Client", "Reviews", "Avg rating", "Response rate %", "Avg response hours", "Unreplied", "Positive %", "Negative %", "Suspected fake", "Demo data"]];
    for (const c of clients) {
      const { analytics: a } = await clientReport(c.id, from, to);
      rows.push([c.name, a.total, a.avgRating, a.responseRate, a.avgResponseHours ?? "", a.unreplied, a.positivePct, a.negativePct, a.suspected, c.isDemo ? "yes" : "no"]);
    }
    csv = toCsv(rows);
    name = `tronx-orm-summary-${month}.csv`;
  } else {
    const client = await db.client.findFirst({ where: { id: clientParam, ...clientScope(user) } });
    if (!client) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const { reviews, analytics: a } = await clientReport(client.id, from, to);
    const header = [
      ["TronX ORM monthly report", client.name, month, client.isDemo ? "DEMO DATA" : ""],
      ["Reviews", a.total, "Avg rating", a.avgRating, "Response rate %", a.responseRate, "Avg response hours", a.avgResponseHours ?? ""],
      [],
      ["Date (UTC)", "Location", "Reviewer", "Rating", "Comment", "Sentiment", "Reply status", "Reply", "Replied at (UTC)", "Suspected fake"],
    ];
    const body = reviews.map((r) => [r.createTime, r.location.title, r.reviewerName, r.rating, r.comment ?? "", r.sentiment, r.replyStatus, r.replyText ?? "", r.replyTime ?? "", r.flagStatus === "SUSPECTED" ? "yes" : ""]);
    csv = toCsv([...header, ...body]);
    name = `tronx-orm-${client.slug}-${month}.csv`;
  }
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` },
  });
}


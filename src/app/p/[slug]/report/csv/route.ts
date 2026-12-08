import { NextResponse, type NextRequest } from "next/server";
import { findPortalClient } from "@/lib/portal";
import { portalMonthReport, istMonth } from "@/lib/portal-data";
import { toCsv } from "@/lib/report";
import { currentUser } from "@/lib/session";

/** Monthly CSV for one portal. Same tenant rules as the pages: a client only gets its own data. */
export async function GET(req: NextRequest, ctx: RouteContext<"/p/[slug]/report/csv">) {
  const { slug } = await ctx.params;
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const found = await findPortalClient(slug);
  if (!found || found.client.agencyId !== user.agencyId || (user.role === "CLIENT" && user.clientId !== found.client.id))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const client = found.client;
  const monthParam = req.nextUrl.searchParams.get("month") ?? istMonth(new Date());
  if (!/^\d{4}-\d{2}$/.test(monthParam)) return NextResponse.json({ error: "month must be YYYY-MM" }, { status: 400 });
  const r = await portalMonthReport(client.id, client.category, monthParam, req.nextUrl.searchParams.get("loc"));
  const rows: unknown[][] = [
    ["TronX ORM monthly report", client.name, r.location?.title ?? "All locations", monthParam],
    ["New reviews", r.cur.count, "Avg rating", r.cur.avgRating ?? "", "Reply rate %", r.cur.replyRate ?? "", "Avg reply hours", r.cur.replyHours ?? ""],
    ["Previous month", r.prevMonth, "Reviews", r.prev.count, "Avg rating", r.prev.avgRating ?? "", "Reply rate %", r.prev.replyRate ?? ""],
    ["Themes", ...r.themes.map((t) => `${t.theme}: ${t.mentions} (${t.positive}+ / ${t.negative}-)`)],
    [],
    ["Date (IST)", "Location", "Reviewer", "Rating", "Comment", "Sentiment", "Replied", "Reply", "Replied at (IST)"],
    ...r.reviews.map((x) => [ist(x.createTime), x.location.title, x.reviewerName, x.rating, x.comment ?? "", x.sentiment, x.replyStatus === "POSTED" ? "yes" : "no", x.replyText ?? "", x.replyTime ? ist(x.replyTime) : ""]),
  ];
  return new NextResponse(toCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${client.slug}-${monthParam}.csv"`, "Cache-Control": "private, no-store" },
  });
}
const ist = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().replace("T", " ").slice(0, 16);

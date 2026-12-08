import { NextResponse, type NextRequest } from "next/server";
import { syncAll } from "@/lib/sync";

export const maxDuration = 300;

/**
 * Scheduled by vercel.json. Vercel Cron sends `Authorization: Bearer $CRON_SECRET`.
 * Daily 10:41 IST: reads reviews for every active location (incremental). Replies are
 * only drafted/posted for locations whose auto-reply was explicitly switched on.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const started = Date.now();
  const { results, remaining } = await syncAll();
  const totals = results.reduce(
    (a, r) => ({ created: a.created + r.created, autoPosted: a.autoPosted + r.autoPosted, queued: a.queued + r.queued, flagged: a.flagged + r.flagged, errors: a.errors + (r.error ? 1 : 0) }),
    { created: 0, autoPosted: 0, queued: 0, flagged: 0, errors: 0 },
  );
  return NextResponse.json({ ok: true, locations: results.length, remaining, ...totals, ms: Date.now() - started, results });
}

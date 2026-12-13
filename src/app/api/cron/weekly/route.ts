import { NextResponse, type NextRequest } from "next/server";
import { runWeeklyRefresh } from "@/lib/rankings";

export const maxDuration = 300;

/**
 * Daily cron (vercel.json) that refreshes each location about once a week: 1–2★ policy
 * checks (DB only), local Maps ranks + nearby competitors (Google Places, if configured)
 * and AI-search visibility (if an AI provider is configured). Never writes to Google.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const r = await runWeeklyRefresh();
  return NextResponse.json({ ok: true, ...r });
}

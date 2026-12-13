"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/session";
import { runWeeklyRefresh } from "@/lib/rankings";

/** Admin "Run now": the same weekly refresh the cron runs (stale locations only), with a shorter budget. */
export async function runWeeklyNowAction(): Promise<{ ok: boolean; text: string }> {
  await requireStaff();
  const r = await runWeeklyRefresh({ budgetMs: 200_000 });
  revalidatePath("/admin/integrations");
  const parts = [
    `Policy-checked ${r.policyChecked} reviews`,
    r.places === "not_configured" ? "rankings skipped (no Places key)" : `${r.rankChecks} rank checks, ${r.competitors} competitor rows for ${r.locations} locations${r.remaining ? `, ${r.remaining} left for the next run` : ""}`,
    r.ai ? `${r.aiChecks} AI checks` : "AI visibility skipped (no AI provider)",
  ];
  return { ok: !r.errors.length, text: `${parts.join(" · ")}${r.errors.length ? ` · errors: ${r.errors.slice(0, 3).join(" | ")}` : ""}` };
}

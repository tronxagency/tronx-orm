import { validateReply, type ReviewInput, type RuleInput } from "./reply-rules";

/** Hard limits for automatic publishing. */
export const AUTO_POST_MIN_RATING = 3; // 1–2★ are never auto-published
export const AUTO_POST_DELAY_MS = 2_000; // pause between posts to Google
export const AUTO_POST_MAX_PER_LOCATION = 10; // per run; the rest wait for the next run
export const AUTO_POST_MAX_PER_RUN = 60; // per cron run across all locations

/**
 * enabledAt cutoff: set when auto-reply goes OFF→ON, kept while it stays ON, cleared when OFF.
 * Only reviews created after this moment are ever handled automatically.
 */
export function nextEnabledAt(existing: { autoReply: boolean; enabledAt: Date | null } | null | undefined, nextAutoReply: boolean, now = new Date()): Date | null {
  if (!nextAutoReply) return null;
  if (existing?.autoReply && existing.enabledAt) return existing.enabledAt;
  return now;
}

/** True when the review is new enough (created strictly after the cutoff and within the max-age window). */
export function isEligibleNewReview(createTime: Date, enabledAt: Date | null, maxAgeDays: number, now = new Date()): boolean {
  if (!enabledAt) return false;
  if (createTime.getTime() <= enabledAt.getTime()) return false;
  if (maxAgeDays > 0 && createTime.getTime() < now.getTime() - maxAgeDays * 86_400_000) return false;
  return true;
}

/**
 * Last gate before a reply is published without a human: all house rules AND no digits at all
 * (apart from the business name / sign-off, e.g. "24 Roots").
 */
export function autoPublishCheck(text: string, review: ReviewInput, rule: RuleInput): { ok: boolean; issues: string[] } {
  const v = validateReply(text, review, rule);
  const issues = [...v.issues];
  let stripped = text;
  for (const keep of [rule.signOff, rule.businessName]) if (keep) stripped = stripped.split(keep).join(" ");
  // also the short form of the business name used in the body ("Oktober - The Brewery" -> "Oktober")
  const short = (rule.businessName ?? "").split(/\s+[-|–·]\s+|\s*\(/)[0].trim();
  if (short) stripped = stripped.split(short).join(" ");
  if (/\d/.test(stripped)) issues.push("Contains a number.");
  if (review.rating < AUTO_POST_MIN_RATING) issues.push("1–2★ reviews are never auto-published.");
  return { ok: issues.length === 0, issues };
}

export const normalizeReplyText = (s: string) => s.replace(/\s+/g, " ").trim();
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

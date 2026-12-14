import { db } from "./db";
import { draftReply } from "./ai";
import { burstCounts, scoreFakeReview } from "./fake-review";
import { analyzeSentiment } from "./sentiment";
import { checkPolicy } from "./policy-check";
import { gbpClientFor } from "./gbp";
import type { RuleInput } from "./reply-rules";
import { AUTO_POST_DELAY_MS, AUTO_POST_MAX_PER_LOCATION, AUTO_POST_MAX_PER_RUN, AUTO_POST_MIN_RATING, autoPublishCheck, isEligibleNewReview, normalizeReplyText, sleep } from "./auto-publish";

/** Shared across one cron run so the global posting cap holds across locations. */
export interface AutoCtx { posted: number }

export interface SyncStats {
  locationId: string;
  title: string;
  fetched: number;
  created: number;
  autoPosted: number;
  queued: number;
  flagged: number;
  error?: string;
}

export function ruleInputFor(loc: { title: string; client: { name: string; category?: string | null }; rule: { tone: string; signOff: string; customInstructions: string | null; doNotMention?: string | null } | null }): RuleInput {
  return {
    tone: loc.rule?.tone ?? "friendly",
    signOff: loc.rule?.signOff ?? `Team ${loc.client.name}`,
    businessName: loc.client.name,
    customInstructions: loc.rule?.customInstructions,
    doNotMention: loc.rule?.doNotMention ?? null,
    category: loc.client.category ?? null,
  };
}

/**
 * Pull reviews for one location from Google (v4, paginated; incremental after the
 * first run) and score them. READ-ONLY toward Google unless the location's rule has
 * auto-reply explicitly ON — only then are replies drafted/posted.
 */
export async function syncLocation(locationId: string, opts: { maxPages?: number; autoCtx?: AutoCtx } = {}): Promise<SyncStats> {
  const loc = await db.location.findUniqueOrThrow({
    where: { id: locationId },
    include: { connection: true, rule: true, client: true },
  });
  const stats: SyncStats = { locationId, title: loc.title, fetched: 0, created: 0, autoPosted: 0, queued: 0, flagged: 0 };
  try {
    const gbp = gbpClientFor(loc);
    // Incremental: re-read a 2-day overlap so edited reviews/replies are picked up.
    const since = loc.reviewsSyncedThrough ? new Date(loc.reviewsSyncedThrough.getTime() - 2 * 86_400_000) : null;
    let totals: { total?: number; avg?: number } = {};
    const reviews = await gbp.listReviews(loc.googleAccountName, loc.googleLocationName, { since, maxPages: opts.maxPages, onTotals: (t) => (totals = t) });
    stats.fetched = reviews.length;

    // Bulk path: one query for what we already have, createMany for new reviews, updates only for changed ones.
    const existing = new Map(
      (await db.review.findMany({ where: { locationId: loc.id }, select: { id: true, googleReviewName: true, rating: true, comment: true, updateTime: true, replyStatus: true, replyText: true } })).map((e) => [e.googleReviewName, e]),
    );
    const toCreate: Record<string, unknown>[] = [];
    for (const r of reviews) {
      const { sentiment, score } = analyzeSentiment(r.comment, r.rating);
      const replyFields = r.reply ? { replyText: r.reply.comment, replyTime: r.reply.updateTime, replyStatus: "POSTED", draftReply: null } : {};
      const ex = existing.get(r.name);
      if (ex) {
        const changed = ex.rating !== r.rating || (ex.comment ?? null) !== (r.comment ?? null) || ex.updateTime.getTime() !== r.updateTime.getTime() || (r.reply && (ex.replyStatus !== "POSTED" || ex.replyText !== r.reply.comment));
        if (changed) await db.review.update({ where: { id: ex.id }, data: { rating: r.rating, comment: r.comment ?? null, updateTime: r.updateTime, sentiment, sentimentScore: score, ...replyFields } });
      } else {
        stats.created++;
        existing.set(r.name, { id: "", googleReviewName: r.name, rating: r.rating, comment: r.comment ?? null, updateTime: r.updateTime, replyStatus: "NONE", replyText: null });
        toCreate.push({
          locationId: loc.id,
          googleReviewName: r.name,
          reviewerName: r.reviewerName,
          reviewerPhotoUrl: r.reviewerPhotoUrl,
          isAnonymous: r.isAnonymous,
          rating: r.rating,
          comment: r.comment ?? null,
          createTime: r.createTime,
          updateTime: r.updateTime,
          sentiment,
          sentimentScore: score,
          ...replyFields,
        });
      }
    }
    for (let i = 0; i < toCreate.length; i += 500) {
      const chunk = toCreate.slice(i, i + 500) as never[];
      try {
        await db.review.createMany({ data: chunk });
      } catch {
        // A concurrent sync inserted some of these: fall back to row-by-row, ignoring duplicates.
        for (const row of chunk) await db.review.create({ data: row }).catch(() => undefined);
      }
    }

    // Fake-review heuristics (flag only; humans report in Google).
    const recent = await db.review.findMany({ where: { locationId: loc.id, createTime: { gte: new Date(Date.now() - 180 * 86_400_000) } } });
    const bursts = burstCounts(recent);
    for (const r of recent) {
      const f = scoreFakeReview({ ...r, sameDayLowRatings: bursts.get(r.id) ?? 0 });
      const flagStatus = r.flagStatus === "NONE" && f.suspected ? "SUSPECTED" : r.flagStatus;
      if (flagStatus === "SUSPECTED" && r.flagStatus === "NONE") stats.flagged++;
      if (f.score !== r.fakeScore || flagStatus !== r.flagStatus)
        await db.review.update({ where: { id: r.id }, data: { fakeScore: f.score, fakeReasons: f.reasons.join("; "), flagStatus } });
    }

    // 1★ automation: policy-check unchecked 1–2★ reviews; auto-flag NEW 1★ into Negative & Flagged.
    stats.flagged += await autoHandleNegatives(loc.id, new Set(toCreate.map((r) => r.googleReviewName as string)), bursts);

    // Safety: never draft/post unless auto-reply was explicitly switched on for this location.
    if (loc.rule?.autoReply) {
      const res = await processRules(loc.id, opts.autoCtx);
      stats.autoPosted = res.autoPosted;
      stats.queued = res.queued;
    }
    const newest = reviews.reduce<Date | null>((m, r) => (!m || r.updateTime > m ? r.updateTime : m), loc.reviewsSyncedThrough ?? null);
    await db.location.update({ where: { id: loc.id }, data: { lastSyncedAt: new Date(), lastSyncError: null, reviewsSyncedThrough: newest, ...(totals.total != null ? { googleTotalReviews: totals.total } : {}), ...(totals.avg != null ? { googleAvgRating: totals.avg } : {}) } });
    if (loc.connectionId) await db.googleConnection.update({ where: { id: loc.connectionId }, data: { lastSyncedAt: new Date() } });
  } catch (err) {
    stats.error = err instanceof Error ? err.message : String(err);
    await db.location.update({ where: { id: loc.id }, data: { lastSyncError: stats.error.slice(0, 500) } });
    // Auth failures mean the connection itself is broken (revoked / expired token).
    if (loc.connectionId && /invalid_grant|401|403|Token has been expired|revoked/i.test(stats.error))
      await db.googleConnection.update({ where: { id: loc.connectionId }, data: { status: "ERROR", lastError: stats.error } });
  }
  return stats;
}

/**
 * Policy-check 1–2★ reviews that were never checked, and auto-flag newly synced 1★ reviews
 * (flaggedBy "automation"). Clear policy violations are marked RECOMMEND_REPORT so the owner
 * can report them on Google in one click. DB-only: nothing is sent to Google.
 */
export async function autoHandleNegatives(locationId: string, newReviewNames: Set<string>, bursts?: Map<string, number>) {
  const rows = await db.review.findMany({
    where: { locationId, rating: { lte: 2 }, OR: [{ policyCheckedAt: null }, { googleReviewName: { in: [...newReviewNames] } }] },
    select: { id: true, googleReviewName: true, rating: true, comment: true, reviewerName: true, reviewerReviewCount: true, flagState: true, createTime: true },
  });
  let flagged = 0;
  const now = new Date();
  for (const r of rows) {
    const p = checkPolicy({ ...r, sameDayLowRatings: bursts?.get(r.id) ?? 0 });
    // Only genuinely new 1★ (posted in the last 30 days) — a first import never floods the queue with history.
    const autoFlag = r.rating === 1 && newReviewNames.has(r.googleReviewName) && r.flagState === "NONE" && r.createTime.getTime() > now.getTime() - 30 * 86_400_000;
    await db.review.update({
      where: { id: r.id },
      data: {
        policyVerdict: p.verdict,
        policyCategory: p.category,
        policyReasons: p.reasons.join("; ") || null,
        policyCheckedAt: now,
        ...(autoFlag
          ? {
              flagState: "FLAGGED",
              flagReason: p.category ?? "OTHER",
              flagNotes: p.verdict === "RECOMMEND_REPORT" ? `Auto-check: recommended to report (${p.reasons.join("; ")})` : "Auto-flagged new 1★ review: looks genuine, reply calmly",
              flaggedBy: "automation",
              flaggedAt: now,
            }
          : {}),
      },
    });
    if (autoFlag) flagged++;
  }
  return flagged;
}

/**
 * Draft replies for NEW unreplied reviews; auto-publish only 3–5★ the rule allows.
 * Safeguards: needs an enabledAt cutoff (only reviews created after it, never the backlog);
 * re-reads the review from Google right before posting and skips anything already replied;
 * house-rule + no-numbers gate; 1–2★ are only ever drafted; rate limited; every outcome logged;
 * any failure falls back to a held draft.
 */
export async function processRules(locationId: string, ctx: AutoCtx = { posted: 0 }) {
  const loc = await db.location.findUniqueOrThrow({ where: { id: locationId }, include: { rule: true, client: true, connection: true } });
  const rule = loc.rule;
  const none = { autoPosted: 0, queued: 0 };
  if (!rule?.autoReply || loc.client.automationPaused) return none;
  if (!rule.enabledAt) {
    // Auto-reply is ON but has no cutoff (switched on by a path that did not set one): start the cutoff now, handle nothing this run.
    await db.automationRule.update({ where: { locationId }, data: { enabledAt: new Date() } });
    return none;
  }
  const ruleInput = ruleInputFor(loc);
  const autoRatings = new Set((rule.autoPostRatings ?? "").split(",").map((s) => Number(s.trim())).filter(Boolean));
  // 1–2★ are NEVER auto-published; they are drafted for approval (or ignored).
  for (const n of [...autoRatings]) if (n < AUTO_POST_MIN_RATING) autoRatings.delete(n);
  if (rule.mode !== "auto") autoRatings.clear();
  const replyRatings = rule.replyRatings ? new Set(rule.replyRatings.split(",").map((s) => Number(s.trim())).filter(Boolean)) : null;
  if (replyRatings && rule.negativeHandling === "ignore") {
    replyRatings.delete(1);
    replyRatings.delete(2);
  }
  const now = new Date();
  const since = rule.maxAgeDays > 0 ? new Date(now.getTime() - rule.maxAgeDays * 86_400_000) : new Date(0);
  const candidates = await db.review.findMany({
    where: { locationId, replyStatus: { in: ["NONE", "FAILED"] }, createTime: { gt: rule.enabledAt, gte: since }, ...(replyRatings ? { rating: { in: [...replyRatings] } } : {}) },
    orderBy: { createTime: "asc" },
    take: 50,
  });
  const pending = candidates.filter((r) => isEligibleNewReview(r.createTime, rule.enabledAt, rule.maxAgeDays, now));

  const log = (type: string, message: string) => db.activity.create({ data: { agencyId: loc.client.agencyId, clientId: loc.clientId, type, message } });
  let autoPosted = 0;
  let queued = 0;
  for (const r0 of pending) {
    let r = r0;
    const blockedAsFake = rule.skipSuspectedFake && r.flagStatus === "SUSPECTED";
    if (autoRatings.has(r.rating) && !blockedAsFake) {
      if (autoPosted >= AUTO_POST_MAX_PER_LOCATION || ctx.posted >= AUTO_POST_MAX_PER_RUN) continue; // stays unreplied; next run picks it up
      // Re-check Google right before posting: never reply over an existing owner reply, never act on a stale rating/comment.
      let fresh;
      try {
        fresh = await gbpClientFor(loc).getReview(r.googleReviewName);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        await log("REPLY_AUTO_SKIPPED", `Auto-reply skipped for ${r.reviewerName} at ${loc.title}: could not re-check Google (${msg.slice(0, 120)})`);
        if (/invalid_grant|401|403|expired|revoked/i.test(msg)) break;
        continue;
      }
      if (!fresh) {
        await log("REPLY_AUTO_SKIPPED", `Auto-reply skipped for ${r.reviewerName} at ${loc.title}: review no longer on Google`);
        continue;
      }
      if (fresh.reply) {
        await db.review.update({ where: { id: r.id }, data: { replyText: fresh.reply.comment, replyTime: fresh.reply.updateTime, replyStatus: "POSTED", draftReply: null } });
        await log("REPLY_AUTO_SKIPPED", `Auto-reply skipped for ${r.reviewerName} (${r.rating}★) at ${loc.title}: already replied on Google`);
        continue;
      }
      if (fresh.rating !== r.rating || (fresh.comment ?? null) !== (r.comment ?? null)) {
        r = await db.review.update({ where: { id: r.id }, data: { rating: fresh.rating, comment: fresh.comment ?? null, updateTime: fresh.updateTime, draftReply: null, draftSource: null } });
        if (!autoRatings.has(r.rating)) {
          const d = await draftReply(r, ruleInput);
          await db.review.update({ where: { id: r.id }, data: { replyStatus: "PENDING_APPROVAL", draftReply: d.text, draftSource: d.source } });
          queued++;
          continue;
        }
      }
      let draft = r.draftReply ? { text: r.draftReply, source: r.draftSource ?? "template" } : await draftReply(r, ruleInput);
      let check = autoPublishCheck(draft.text, r, ruleInput);
      if (!check.ok && r.draftReply) {
        draft = await draftReply({ ...r, id: `${r.id}-r` }, ruleInput);
        check = autoPublishCheck(draft.text, r, ruleInput);
      }
      if (!check.ok) {
        await db.review.update({ where: { id: r.id }, data: { replyStatus: "PENDING_APPROVAL", draftReply: draft.text, draftSource: draft.source } });
        await log("REPLY_AUTO_HELD", `Auto-reply held as draft for ${r.reviewerName} (${r.rating}★) at ${loc.title}: ${check.issues.join(" ")}`);
        queued++;
        continue;
      }
      if (autoPosted > 0 || ctx.posted > 0) await sleep(AUTO_POST_DELAY_MS);
      const ok = await postReply(r.id, draft.text, "automation");
      if (ok.ok) {
        autoPosted++;
        ctx.posted++;
      } else if (/invalid_grant|401|403|expired|revoked/i.test(ok.error ?? "")) {
        break;
      }
    } else {
      const draft = r.draftReply ? { text: r.draftReply, source: r.draftSource ?? "template" } : await draftReply(r, ruleInput);
      await db.review.update({ where: { id: r.id }, data: { replyStatus: "PENDING_APPROVAL", draftReply: draft.text, draftSource: draft.source } });
      queued++;
    }
  }
  return { autoPosted, queued };
}

export async function postReply(reviewId: string, text: string, actor: string): Promise<{ ok: boolean; error?: string }> {
  const review = await db.review.findUniqueOrThrow({
    where: { id: reviewId },
    include: { location: { include: { connection: true, client: true } } },
  });
  const auto = actor === "automation";
  // Server-side guard: automation can never publish a 1–2★ reply, whatever the rule says.
  if (auto && review.rating < AUTO_POST_MIN_RATING) {
    await db.review.update({ where: { id: reviewId }, data: { replyStatus: "PENDING_APPROVAL", draftReply: text, replyError: "1–2★ replies are never auto-published" } });
    return { ok: false, error: "1–2★ replies are never auto-published" };
  }
  const where = `${review.reviewerName} (${review.rating}★) at ${review.location.title}`;
  try {
    const gbp = gbpClientFor(review.location);
    const res = await gbp.updateReply(review.googleReviewName, text);
    await db.review.update({
      where: { id: reviewId },
      data: { replyText: res.comment, replyTime: res.updateTime, replyStatus: "POSTED", draftReply: null, replyError: null },
    });
    let note = "";
    if (auto) {
      // Verify the reply landed on the right review.
      try {
        const back = await gbp.getReview(review.googleReviewName);
        note = back?.reply && normalizeReplyText(back.reply.comment) === normalizeReplyText(text) ? " — verified on Google" : " — WARNING: could not confirm on Google, please check";
      } catch {
        note = " — WARNING: could not confirm on Google, please check";
      }
    }
    await db.activity.create({
      data: {
        agencyId: review.location.client.agencyId,
        clientId: review.location.clientId,
        type: "REPLY_POSTED",
        message: `${auto ? "Auto-replied" : `${actor} replied`} to ${where}${note}`,
      },
    });
    return { ok: true };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    // Automation falls back to a held draft (so it is not retried blindly); manual failures stay FAILED.
    await db.review.update({ where: { id: reviewId }, data: { replyStatus: auto ? "PENDING_APPROVAL" : "FAILED", replyError: error, draftReply: text } });
    if (auto) await db.activity.create({ data: { agencyId: review.location.client.agencyId, clientId: review.location.clientId, type: "REPLY_AUTO_FAILED", message: `Auto-reply failed for ${where}; kept as a draft for approval: ${error.slice(0, 160)}` } });
    return { ok: false, error };
  }
}

/**
 * Sync every active location, least-recently-synced first, within a time budget
 * (Vercel function limit). Whatever is left is picked up by the next run / "Sync now".
 */
export async function syncAll(agencyId?: string, budgetMs = 200_000) {
  const started = Date.now();
  const locations = await db.location.findMany({
    where: { connectionId: { not: null }, client: { status: "ACTIVE", ...(agencyId ? { agencyId } : {}) } },
    orderBy: [{ lastSyncedAt: { sort: "asc", nulls: "first" } }],
    select: { id: true },
  });
  const results: SyncStats[] = [];
  const autoCtx: AutoCtx = { posted: 0 };
  for (const l of locations) {
    if (Date.now() - started > budgetMs) break;
    results.push(await syncLocation(l.id, { autoCtx }));
  }
  return { results, remaining: locations.length - results.length };
}

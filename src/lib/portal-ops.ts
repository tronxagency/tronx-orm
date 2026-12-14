import { normalizeSignOff, signOffForInput } from "./reply-rules";
import { db } from "./db";
import { draftReply } from "./ai";
import { gbpClientFor } from "./gbp";
import { nextEnabledAt } from "./auto-publish";
import { ruleInputFor } from "./sync";

/**
 * Client-portal operations. Every function takes the effective signed-in user and
 * enforces tenant isolation itself, so API routes stay thin. Only CLIENT users act
 * here (agency staff use /admin); a review/location of another client is "not found".
 */
export type PortalUser = { id: string; email: string; role: string; clientId: string | null; agencyId: string; viewingAs?: boolean };

export class PortalError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export const REPLY_MAX = 4000;
export const FLAG_REASONS = {
  SPAM_FAKE: "Spam / fake review",
  CONFLICT: "Conflict of interest (competitor, ex-employee)",
  OFF_TOPIC: "Off-topic / not about this business",
  PROFANITY: "Profanity / harassment / hate",
  NEVER_VISITED: "Reviewer never visited",
  OTHER: "Other",
} as const;
export type FlagReason = keyof typeof FLAG_REASONS;
export const FLAG_STATES = ["NONE", "FLAGGED", "REPORTED", "RESOLVED", "DISMISSED"] as const;
export type FlagState = (typeof FLAG_STATES)[number];
export const TONE_OPTIONS = { warm: "Warm", formal: "Formal", friendly: "Friendly", concise: "Concise" } as const;

function requireClient(user: PortalUser | null | undefined): asserts user is PortalUser & { clientId: string } {
  if (!user) throw new PortalError("Please sign in again.", 401);
  if (user.role !== "CLIENT" || user.viewingAs || !user.clientId) throw new PortalError("Only the business owner can do this from the portal. Agency staff use /admin.", 403);
}

export async function reviewForClient(user: PortalUser | null | undefined, reviewId: string) {
  requireClient(user);
  const review = await db.review.findFirst({
    where: { id: String(reviewId), location: { clientId: user.clientId } },
    include: { location: { include: { connection: true, client: true, rule: true } } },
  });
  if (!review) throw new PortalError("Review not found.", 404);
  return { user, review };
}

export function validateReplyText(text: unknown): string {
  const t = typeof text === "string" ? text.replace(/\r\n/g, "\n").trim() : "";
  if (t.length < 2) throw new PortalError("Reply text is empty.", 400);
  if (t.length > REPLY_MAX) throw new PortalError(`Replies must be under ${REPLY_MAX.toLocaleString("en-IN")} characters.`, 400);
  return t;
}

/** Turn Google/API failures into a message an owner can act on. */
export function friendlyGoogleError(raw: string): string {
  const s = raw.toLowerCase();
  if (s.includes("not connected") || s.includes("no google connection")) return "This location isn't connected to Google yet. Your reply is saved as a draft; TronX will connect it and publish.";
  if (s.includes("invalid_grant") || s.includes("unauthenticated") || s.includes("401") || s.includes("token"))
    return "The Google connection needs to be renewed by TronX. Your reply is saved as a draft and nothing was lost. We've been notified.";
  if (s.includes("404") || s.includes("not found")) return "Google couldn't find this review (it may have been deleted or not synced yet). Your reply is saved as a draft.";
  if (s.includes("403") || s.includes("permission")) return "Google refused the change (missing permission on this Business Profile). Your reply is saved as a draft; TronX will check access.";
  if (s.includes("429") || s.includes("quota")) return "Google is rate-limiting right now. Your reply is saved as a draft; try again in a few minutes.";
  return "Google didn't accept the reply right now. Your reply is saved as a draft so nothing is lost; please try again or contact TronX.";
}

/**
 * Publish a new reply or EDIT an already-published one (GBP v4 PUT …/reviews/{id}/reply).
 * On failure the text is kept as a draft and an already-live reply stays live (unchanged).
 */
export async function publishReply(u: PortalUser | null | undefined, reviewId: string, text: unknown) {
  const { user, review } = await reviewForClient(u, reviewId);
  const t = validateReplyText(text);
  const wasPosted = review.replyStatus === "POSTED" && !!review.replyText;
  if (wasPosted && review.replyText?.trim() === t) return { ok: true, published: false, message: "No changes to publish." };
  const agencyId = review.location.client.agencyId;
  try {
    if (!review.location.connection) throw new Error("not connected");
    const res = await gbpClientFor(review.location).updateReply(review.googleReviewName, t);
    await db.review.update({
      where: { id: review.id },
      data: {
        replyText: res.comment ?? t,
        replyTime: res.updateTime ?? new Date(),
        replyStatus: "POSTED",
        draftReply: null,
        draftSource: null,
        replyError: null,
        clientApprovedAt: null,
        replyUpdatedBy: user.email,
        ...(wasPosted ? { replyEditedAt: new Date() } : {}),
      },
    });
    await db.replyRevision.create({ data: { reviewId: review.id, action: wasPosted ? "EDITED" : "POSTED", text: t, actor: user.email } });
    await db.activity.create({
      data: { agencyId, clientId: review.location.clientId, type: wasPosted ? "REPLY_EDITED" : "REPLY_POSTED", message: `${user.email} ${wasPosted ? "edited the live reply" : "replied"} to ${review.reviewerName} (${review.rating}★) at ${review.location.title}` },
    });
    return { ok: true, published: true, message: wasPosted ? "Reply updated on Google." : "Reply published on Google." };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    await db.review.update({
      where: { id: review.id },
      // Keep a live reply live: only the draft + error change.
      data: { draftReply: t, draftSource: "client", replyError: raw.slice(0, 500), ...(wasPosted ? {} : { replyStatus: "FAILED" }) },
    });
    await db.replyRevision.create({ data: { reviewId: review.id, action: "EDIT_FAILED", text: t, actor: user.email, error: raw.slice(0, 500) } });
    await db.activity.create({ data: { agencyId, clientId: review.location.clientId, type: "REPLY_FAILED", message: `Publishing ${wasPosted ? "an edited" : "a"} reply by ${user.email} failed (${raw.slice(0, 120)}); saved as draft` } });
    return { ok: false, published: false, savedDraft: true, message: friendlyGoogleError(raw) };
  }
}

export async function saveDraft(u: PortalUser | null | undefined, reviewId: string, text: unknown) {
  const { user, review } = await reviewForClient(u, reviewId);
  const t = validateReplyText(text);
  await db.review.update({
    where: { id: review.id },
    data: { draftReply: t, draftSource: "client", clientSuggestedBy: user.email, ...(review.replyStatus === "POSTED" ? {} : { replyStatus: "PENDING_APPROVAL" }) },
  });
  await db.replyRevision.create({ data: { reviewId: review.id, action: "DRAFT_SAVED", text: t, actor: user.email } });
  return { ok: true, message: "Draft saved." };
}

export async function rejectDraft(u: PortalUser | null | undefined, reviewId: string) {
  const { user, review } = await reviewForClient(u, reviewId);
  if (!review.draftReply) throw new PortalError("There is no draft to reject.", 400);
  await db.review.update({
    where: { id: review.id },
    data: { draftReply: null, draftSource: null, clientApprovedAt: null, replyError: null, ...(review.replyStatus === "POSTED" ? {} : { replyStatus: "NONE" }) },
  });
  await db.replyRevision.create({ data: { reviewId: review.id, action: "REJECTED", text: review.draftReply, actor: user.email } });
  return { ok: true, message: "Draft rejected." };
}

export async function generateDraft(u: PortalUser | null | undefined, reviewId: string) {
  const { review } = await reviewForClient(u, reviewId);
  const d = await draftReply(review, ruleInputFor(review.location));
  return { ok: true, text: d.text, source: d.source };
}

// ---- flags ------------------------------------------------------------------------
export type FlagAction = "flag" | "reported" | "resolve" | "dismiss" | "reopen" | "clear";
const NEXT_STATE: Record<FlagAction, FlagState> = { flag: "FLAGGED", reported: "REPORTED", resolve: "RESOLVED", dismiss: "DISMISSED", reopen: "FLAGGED", clear: "NONE" };

export function googleReviewLinks(review: { googleReviewName: string; location: { mapsUri: string | null; placeId: string | null } }) {
  return {
    // Google has no API to report a review: the owner reports it from Maps / Business Profile.
    maps: review.location.mapsUri ?? (review.location.placeId ? `https://www.google.com/maps/place/?q=place_id:${review.location.placeId}` : null),
    reviewsManager: "https://business.google.com/reviews",
    policyHelp: "https://support.google.com/business/answer/4596773",
    reportHelp: "https://support.google.com/business/workflow/9945796",
  };
}

export async function applyFlag(
  actor: { email: string; agencyId: string },
  review: { id: string; flagState: string; reviewerName: string; rating: number; location: { clientId: string; title: string } },
  action: FlagAction,
  input: { reason?: unknown; notes?: unknown } = {},
) {
  if (!(action in NEXT_STATE)) throw new PortalError("Unknown flag action.", 400);
  const reason = typeof input.reason === "string" && input.reason in FLAG_REASONS ? (input.reason as FlagReason) : undefined;
  if (action === "flag" && !reason) throw new PortalError("Pick a reason for flagging.", 400);
  const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 1000) : undefined;
  if ((action === "reported" || action === "resolve" || action === "dismiss") && review.flagState === "NONE" && action !== "resolve")
    throw new PortalError("Flag the review first.", 400);
  const now = new Date();
  const next = NEXT_STATE[action];
  await db.review.update({
    where: { id: review.id },
    data: {
      flagState: next,
      ...(action === "flag" ? { flagReason: reason, flagNotes: notes ?? null, flaggedBy: actor.email, flaggedAt: now, reportedAt: null, flagClosedAt: null } : {}),
      ...(action === "reopen" ? { flagClosedAt: null } : {}),
      ...(action === "reported" ? { reportedAt: now, ...(notes ? { flagNotes: notes } : {}) } : {}),
      ...(action === "resolve" || action === "dismiss" ? { flagClosedAt: now, ...(notes ? { flagNotes: notes } : {}) } : {}),
      ...(action === "clear" ? { flagReason: null, flagNotes: null, flaggedBy: null, flaggedAt: null, reportedAt: null, flagClosedAt: null } : {}),
    },
  });
  await db.activity.create({
    data: {
      agencyId: actor.agencyId,
      clientId: review.location.clientId,
      type: `FLAG_${next}`,
      message: `${actor.email}: ${action === "flag" ? `flagged (${FLAG_REASONS[reason!]})` : action === "clear" ? "removed the flag from" : `marked ${next.toLowerCase().replace("_", " ")}`} review by ${review.reviewerName} (${review.rating}★) at ${review.location.title}`,
    },
  });
  return { ok: true, state: next };
}

export async function flagReview(u: PortalUser | null | undefined, reviewId: string, action: FlagAction, input: { reason?: unknown; notes?: unknown } = {}) {
  const { user, review } = await reviewForClient(u, reviewId);
  return applyFlag(user, review, action, input);
}

// ---- automation ---------------------------------------------------------------------
export type RatingRule = "auto" | "draft" | "off";
export interface AutomationSettings {
  autoReply: boolean;
  mode: "auto" | "draft";
  high: RatingRule; // 4–5★
  mid: RatingRule; // 3★
  negative: "draft_flag" | "off"; // 1–2★ — never auto-published
  tone: keyof typeof TONE_OPTIONS;
  signOff: string;
  customInstructions: string;
  doNotMention: string;
}

const ratingsOf = (csv: string) => new Set(csv.split(",").map((s) => Number(s.trim())).filter(Boolean));

/** Read a stored rule as UI settings. */
export function settingsFromRule(rule: { autoReply: boolean; mode: string; autoPostRatings: string; replyRatings: string; negativeHandling: string; tone: string; signOff: string; customInstructions: string | null; doNotMention: string | null } | null, clientName: string): AutomationSettings {
  if (!rule) return { autoReply: false, mode: "draft", high: "draft", mid: "draft", negative: "draft_flag", tone: "friendly", signOff: `Team ${clientName}`, customInstructions: "", doNotMention: "" };
  const auto = ratingsOf(rule.autoPostRatings);
  const reply = ratingsOf(rule.replyRatings);
  const level = (rs: number[]): RatingRule => (rs.every((r) => auto.has(r)) ? "auto" : rs.some((r) => reply.has(r)) ? "draft" : "off");
  const tone = (rule.tone === "warm-elegant" ? "warm" : rule.tone === "casual" ? "friendly" : rule.tone) as AutomationSettings["tone"];
  return {
    autoReply: rule.autoReply,
    mode: rule.mode === "auto" ? "auto" : "draft",
    high: level([4, 5]),
    mid: level([3]),
    negative: rule.negativeHandling === "ignore" || (!reply.has(1) && !reply.has(2)) ? "off" : "draft_flag",
    tone: tone in TONE_OPTIONS ? tone : "friendly",
    signOff: signOffForInput(rule.signOff),
    customInstructions: rule.customInstructions ?? "",
    doNotMention: rule.doNotMention ?? "",
  };
}

/** Validate untrusted input → DB fields. 1–2★ can never be in autoPostRatings. */
export function parseSettings(input: unknown): { data: AutomationSettings; db: { autoReply: boolean; mode: string; autoPostRatings: string; replyRatings: string; negativeHandling: string; tone: string; signOff: string; customInstructions: string | null; doNotMention: string | null } } {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const pick = <T extends string>(v: unknown, allowed: readonly T[], label: string): T => {
    if (typeof v !== "string" || !allowed.includes(v as T)) throw new PortalError(`Invalid ${label}.`, 400);
    return v as T;
  };
  if (typeof o.autoReply !== "boolean") throw new PortalError("Invalid auto-reply switch.", 400);
  const data: AutomationSettings = {
    autoReply: o.autoReply,
    mode: pick(o.mode, ["auto", "draft"] as const, "mode"),
    high: pick(o.high, ["auto", "draft", "off"] as const, "4–5★ rule"),
    mid: pick(o.mid, ["auto", "draft", "off"] as const, "3★ rule"),
    negative: pick(o.negative, ["draft_flag", "off"] as const, "1–2★ rule"),
    tone: pick(o.tone, Object.keys(TONE_OPTIONS) as (keyof typeof TONE_OPTIONS)[], "tone"),
    signOff: typeof o.signOff === "string" ? normalizeSignOff(o.signOff) : "",
    customInstructions: typeof o.customInstructions === "string" ? o.customInstructions.trim() : "",
    doNotMention: typeof o.doNotMention === "string" ? o.doNotMention.trim() : "",
  };
  if (data.signOff.length < 2 || data.signOff.length > 80) throw new PortalError("Sign-off must be 2–80 characters (e.g. “Team Oktober”).", 400);
  if (data.customInstructions.length > 1000) throw new PortalError("Custom instructions must be under 1,000 characters.", 400);
  if (data.doNotMention.length > 500) throw new PortalError("Do-not-mention list must be under 500 characters.", 400);
  const auto: number[] = [];
  const reply: number[] = [];
  if (data.negative === "draft_flag") reply.push(1, 2);
  if (data.mid !== "off") reply.push(3);
  if (data.mid === "auto") auto.push(3);
  if (data.high !== "off") reply.push(4, 5);
  if (data.high === "auto") auto.push(4, 5);
  return {
    data,
    db: {
      autoReply: data.autoReply,
      mode: data.mode,
      autoPostRatings: auto.join(","),
      replyRatings: reply.join(","),
      negativeHandling: data.negative === "off" ? "ignore" : "draft_flag",
      tone: data.tone,
      signOff: data.signOff,
      customInstructions: data.customInstructions || null,
      doNotMention: data.doNotMention || null,
    },
  };
}

/** Save automation for one location of the client, or all of them (locationId = "all"). */
export async function saveAutomation(u: PortalUser | null | undefined, locationId: string, input: unknown) {
  requireClient(u);
  const user = u;
  const client = await db.client.findUniqueOrThrow({ where: { id: user.clientId } });
  const { data, db: fields } = parseSettings(input);
  if (data.autoReply && client.automationPaused) throw new PortalError(`Automation is paused by TronX${client.automationPausedReason ? `: ${client.automationPausedReason}` : ""}. Contact your account manager.`, 409);
  const locs = await db.location.findMany({ where: { clientId: user.clientId, ...(locationId === "all" ? {} : { id: String(locationId) }) }, select: { id: true, title: true } });
  if (!locs.length) throw new PortalError("Location not found.", 404);
  const now = new Date();
  for (const l of locs) {
    const existing = await db.automationRule.findUnique({ where: { locationId: l.id }, select: { autoReply: true, enabledAt: true } });
    const enabledAt = nextEnabledAt(existing, fields.autoReply, now);
    await db.automationRule.upsert({
      where: { locationId: l.id },
      create: { locationId: l.id, maxAgeDays: 30, ...fields, enabledAt, updatedBy: user.email },
      update: { ...fields, enabledAt, updatedBy: user.email },
    });
  }
  await db.activity.create({
    data: {
      agencyId: user.agencyId,
      clientId: user.clientId,
      type: "AUTOMATION_UPDATED",
      message: `${user.email} set automation ${data.autoReply ? `ON (${data.mode === "auto" ? "auto-publish" : "drafts for approval"})` : "OFF"} for ${locationId === "all" ? `all ${locs.length} location(s)` : locs[0].title}`,
    },
  });
  return { ok: true, updated: locs.length, settings: data };
}

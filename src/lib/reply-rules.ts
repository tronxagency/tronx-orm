/**
 * TRONX house reply rules. These are the defaults baked into every
 * AutomationRule; they are enforced on AI drafts AND on templates.
 *
 * - 2–4 sentences (sign-off not counted)
 * - Use the guest's first name and something specific they said
 * - No emojis, discounts/offers, star counts or phone numbers
 * - 1–2★: gentle, never repeat or accept the reviewer's claims
 * - Rating with no comment: ask for date, time and bill number
 */

import { composeReply } from "./reply-composer";

export type Tone = "friendly" | "formal" | "warm-elegant" | "casual" | "warm" | "concise";

export interface ReviewInput {
  /** Stable id used to vary wording between reviews */
  seed?: string;
  reviewerName: string;
  rating: number;
  comment?: string | null;
  isAnonymous?: boolean;
}

export interface RuleInput {
  tone: Tone | string;
  signOff: string;
  businessName: string;
  customInstructions?: string | null;
  doNotMention?: string | null;
  /** Client category (Restaurant, Salon, Hospital/Clinic…) for wording */
  category?: string | null;
}

export const HOUSE_RULES = [
  "Write 2 to 4 sentences, not counting the sign-off.",
  "Address the guest by first name and mention something specific they wrote.",
  "Never use emojis, discounts, offers, coupons, star counts or phone numbers.",
  "For 1–2 star reviews be gentle and apologetic for their experience, but never repeat, confirm or accept the reviewer's specific claims.",
  "If the rating has no written comment, thank them and ask them to share the date, time and bill number of their visit so the team can look into it.",
  "End with the sign-off on its own line.",
  "Sound like a real person from the team: vary your wording, no corporate clichés such as 'valuable feedback', 'we strive to' or 'look forward to welcoming you back'.",
];

/** Stock phrases that make replies read like templates. */
export const TEMPLATED_RE =
  /(valuable feedback|we strive to|look forward to welcoming you back|your satisfaction is our (?:top )?priority|sorry for the inconvenience caused|thank you for choosing us|we appreciate your business|we hope to serve you again|glad you had a great experience|dear valued (?:guest|customer)|thanks for your feedback)/i;

/** Claim words a low-star reply must never echo back from the review. */
const CLAIM_WORDS = ["rude", "dirty", "stale", "cold", "worst", "pathetic", "cockroach", "insect", "hair", "poisoning", "overcharged", "cheated", "fraud", "unhygienic", "disgusting", "horrible", "terrible", "smelly", "raw", "burnt", "abusive", "misbehaved", "scam", "fake"];

const GENERIC_NAMES = new Set(["a google user", "google user", "anonymous", "user"]);

/** Extract a human first name, or null when the name is unusable. */
export function firstName(name: string | null | undefined): string | null {
  if (!name) return null;
  const cleaned = name.trim().replace(/\s+/g, " ");
  if (!cleaned || GENERIC_NAMES.has(cleaned.toLowerCase())) return null;
  const first = cleaned.split(" ")[0].replace(/[^\p{L}'-]/gu, "");
  if (first.length < 2) return null;
  // Title-case names that arrive ALL CAPS or all lower.
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

export function hasComment(review: ReviewInput): boolean {
  return !!review.comment && review.comment.trim().length > 0;
}

// --- Validation -------------------------------------------------------------

const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/u;
const DISCOUNT_RE =
  /\b(discount|% ?off|\d+ ?percent|coupon|voucher|promo(?:tion)?|offer code|free (?:meal|dessert|drink|starter)|complimentary|cashback)\b/i;
const STAR_RE = /\b(\d|one|two|three|four|five)[- ]?(star|stars|★)\b|★|⭐/i;
const PHONE_RE = /(\+?\d[\d\s-]{8,}\d)/;

export function splitSentences(body: string): string[] {
  return body
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Remove the sign-off (last line or trailing occurrence) before counting sentences. */
export function stripSignOff(text: string, signOff: string): string {
  let t = text.trim();
  const so = signOff.trim();
  if (so && t.endsWith(so)) t = t.slice(0, -so.length).trim();
  // Formal sign-offs such as "Warm regards," may sit on the line before.
  t = t.replace(/(warm regards|regards|best wishes|sincerely|with gratitude),?\s*$/i, "").trim();
  return t;
}

export interface ValidationResult {
  ok: boolean;
  issues: string[];
}

export function validateReply(text: string, review: ReviewInput, rule: RuleInput): ValidationResult {
  const issues: string[] = [];
  const body = stripSignOff(text, rule.signOff);
  const count = splitSentences(body).length;
  if (count < 2 || count > 4) issues.push(`Reply must be 2–4 sentences (has ${count}).`);
  if (EMOJI_RE.test(text)) issues.push("Contains an emoji.");
  if (DISCOUNT_RE.test(text)) issues.push("Mentions a discount or offer.");
  if (STAR_RE.test(text)) issues.push("Mentions a star count.");
  if (PHONE_RE.test(text)) issues.push("Contains a phone number.");
  const fn = firstName(review.reviewerName);
  if (fn && !text.toLowerCase().includes(fn.toLowerCase())) issues.push(`Doesn't use the guest's first name (${fn}).`);
  if (rule.signOff && !text.trim().endsWith(rule.signOff.trim())) issues.push(`Missing sign-off "${rule.signOff}".`);
  if (!hasComment(review) && !/date/i.test(text)) issues.push("No-comment rating: ask for the date, time and bill number.");
  if (review.rating <= 2 && /\b(you are right|you're right|we admit|our fault|we accept)\b/i.test(text))
    issues.push("Low-star reply must not accept the reviewer's claims.");
  if (review.rating <= 2 && hasComment(review)) {
    const c = review.comment!.toLowerCase();
    const echoed = CLAIM_WORDS.filter((w) => new RegExp(`\\b${w}`).test(c) && new RegExp(`\\b${w}`, "i").test(body));
    if (echoed.length) issues.push(`Low-star reply repeats the reviewer's claim (${echoed.join(", ")}).`);
  }
  if (TEMPLATED_RE.test(text)) issues.push("Uses a templated stock phrase.");
  return { ok: issues.length === 0, issues };
}

// --- Template fallback (used when no AI key, or AI output fails validation) --

const STOP = new Set(
  "the a an and or but was were is are it this that very really so to of in on for with at we i my our you they their had have has be been just also too place food".split(
    " ",
  ),
);

/** Pick a short specific detail from the comment (a dish, staff, ambience…). */
export function pickDetail(comment: string): string | null {
  const known = [
    "ambience", "ambiance", "service", "staff", "biryani", "dosa", "coffee", "cocktails", "music", "view", "decor",
    "desserts", "dessert", "starters", "buffet", "drinks", "hospitality", "venue", "food quality", "taste", "rooftop",
    "filter coffee", "mocktails", "brunch", "pasta", "pizza", "thali", "decoration", "parking", "dj", "lake view",
  ];
  const lower = comment.toLowerCase();
  const found = known.filter((k) => new RegExp(`\\b${k}\\b`).test(lower));
  // Drop hits contained in a longer hit ("coffee" inside "filter coffee").
  const hits = found.filter((k) => !found.some((o) => o !== k && o.includes(k)));
  if (hits.length) return hits.slice(0, 2).join(" and ");
  const words = lower.match(/\p{L}{4,}/gu)?.filter((w) => !STOP.has(w)) ?? [];
  return words[0] ?? null;
}

/** Rich, non-repeating composer (see reply-composer.ts). */
export function templateReply(review: ReviewInput, rule: RuleInput): string {
  return composeReply(review, rule);
}

/** Previous simple template, kept for reference/tests of the old behaviour. */
export function legacyTemplateReply(review: ReviewInput, rule: RuleInput): string {
  const fn = firstName(review.reviewerName);
  const hi = fn ? `${rule.tone === "formal" ? "Dear" : "Hi"} ${fn},` : rule.tone === "formal" ? "Dear Guest," : "Hello,";
  const biz = rule.businessName;
  let body: string;

  if (!hasComment(review)) {
    body =
      review.rating >= 4
        ? `Thank you for taking the time to rate ${biz}. We would love to know more about your visit, so please share the date, time and bill number with us. It helps our team keep getting things right for you.`
        : `Thank you for taking the time to rate ${biz}. We would like to understand your visit better, so please share the date, time and bill number with us. Our team will look into it personally.`;
  } else {
    const detail = pickDetail(review.comment!) ?? "your visit";
    if (review.rating >= 4) {
      body = `Thank you for the lovely words about the ${detail}. It means a lot to our team that you enjoyed your time at ${biz}. We look forward to welcoming you back soon.`;
    } else if (review.rating === 3) {
      body = `Thank you for sharing your thoughts on the ${detail}. Your feedback helps us improve every visit at ${biz}. We hope to give you an even better experience next time.`;
    } else {
      body = `We are sorry to hear your visit did not feel right, and thank you for sharing your thoughts on the ${detail}. We take every guest's experience at ${biz} seriously and would like to understand more. Please share the date, time and bill number of your visit so our team can look into it.`;
    }
  }
  if (rule.tone === "formal") body = body.replace(/lovely words/g, "kind words").replace(/We look forward/g, "We would be delighted");
  const lead = body.charAt(0).toLowerCase() + body.slice(1);
  return `${hi} ${lead}\n\n${rule.signOff}`;
}

/** Remove things the rules forbid, as a last-resort cleanup on AI output. */
export function sanitizeReply(text: string): string {
  return text
    .replace(new RegExp(EMOJI_RE.source, "gu"), "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function buildSystemPrompt(rule: RuleInput): string {
  const toneText: Record<string, string> = {
    friendly: "warm, friendly and professional",
    formal: "formal, courteous and polished",
    "warm-elegant": "warm, graceful and elegant",
    casual: "relaxed and conversational but still professional",
    warm: "warm, heartfelt and gracious",
    concise: "brief and to the point (2 short sentences), still polite",
  };
  return [
    `You write public owner replies to Google reviews for ${rule.businessName}.`,
    `Tone: ${toneText[rule.tone] ?? rule.tone}.`,
    "Rules:",
    ...HOUSE_RULES.map((r) => `- ${r}`),
    `- The sign-off is exactly: "${rule.signOff}"`,
    rule.customInstructions ? `Extra instructions from the business: ${rule.customInstructions}` : "",
    rule.doNotMention ? `Never mention: ${rule.doNotMention}` : "",
    "Return only the reply text.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildUserPrompt(review: ReviewInput): string {
  return [
    `Reviewer name: ${review.reviewerName}`,
    `Rating: ${review.rating} out of 5 (do not mention the number in the reply)`,
    `Comment: ${hasComment(review) ? review.comment : "(no written comment)"}`,
  ].join("\n");
}

/** "Warm regards, Team Mirabilis" (typed on one line) → "Warm regards,\nTeam Mirabilis". */
export function normalizeSignOff(raw: string): string {
  const t = raw.replace(/\r/g, "").trim();
  const m = t.match(/^(warm regards|kind regards|best regards|regards|with gratitude|sincerely|warmly|cheers),\s*(\S.*)$/i);
  return m ? `${m[1]},\n${m[2].trim()}` : t.replace(/\s*\n\s*/g, " ");
}
/** Single-line display of a sign-off for <input> fields. */
export const signOffForInput = (s: string) => s.replace(/\n/g, " ");

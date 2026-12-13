/**
 * Automatic policy check for 1–2★ reviews against Google's prohibited-content rules.
 * Only CLEAR violations are marked "Recommended to report"; everything else is GENUINE
 * and should get a calm public reply. Nothing is ever reported automatically —
 * Google has no reporting API, and genuine reviews must never be bulk-reported.
 */
export type PolicyCategory = "SPAM_FAKE" | "CONFLICT" | "OFF_TOPIC" | "PROFANITY" | "NEVER_VISITED";
export interface PolicyResult {
  verdict: "RECOMMEND_REPORT" | "GENUINE";
  category: PolicyCategory | null;
  reasons: string[];
}
export interface PolicyInput {
  rating: number;
  comment?: string | null;
  reviewerName?: string;
  reviewerReviewCount?: number | null;
  /** Other ≤2★ reviews on the same location within ±24h */
  sameDayLowRatings?: number;
}

const RULES: { cat: PolicyCategory; re: RegExp; reason: string }[] = [
  { cat: "NEVER_VISITED", re: /\b(never (?:visited|been|went|go)|haven'?t (?:visited|been)|have not (?:visited|been)|didn'?t (?:visit|go)|did not (?:visit|go)|not visited|without visiting|heard (?:from|that)|my friend (?:said|told)|someone told me|i was told)\b/i, reason: "Says they never visited / second-hand account" },
  { cat: "PROFANITY", re: /\b(f+u+c+k\w*|sh[i1]t+y?|bitch\w*|bastard\w*|asshole\w*|motherf\w*|dick(?:head)?|chutiy\w*|madarch\w*|bhench\w*|behench\w*|gaand\w*|gandu\w*|harami\w*|randi\w*|lanja\w*|kojja\w*|dengu\w*|lafang\w*|kutt[ae]\w*)\b/i, reason: "Profanity or abusive language" },
  { cat: "CONFLICT", re: /\b(ex[- ]?employee|former (?:employee|staff)|i (?:used to )?work(?:ed)? (?:here|there|at this)|salary (?:not|wasn'?t|was not) (?:paid|given)|(?:go|went) to [A-Z][\w&' ]{2,30} instead|better (?:go|visit|try) [A-Z][\w&' ]{2,30}|visit our (?:restaurant|cafe|store|shop|salon|hotel|outlet)|our (?:restaurant|cafe|shop|salon|hotel) is (?:better|cheaper))\b/, reason: "Conflict of interest (employee / competitor promotion)" },
  { cat: "SPAM_FAKE", re: /(https?:\/\/|www\.\S+|\b\S+\.(?:com|in|net|org|xyz|io)\b|\bwhats\s?app (?:me|us|on)\b|\bcall (?:me|us) (?:at|on)\b|\b(?:\+?91[\s-]?)?[6-9]\d{9}\b|\b(?:earn money|work from home|loan|bitcoin|crypto|investment plan|telegram)\b)/i, reason: "Spam: links, phone numbers or promotion" },
  { cat: "OFF_TOPIC", re: /\b(vote (?:for|bjp|congress|brs|tdp|ysrcp)|election|bjp|congress party|brs party|tdp|ysrcp|janasena|modi|kcr|ktr|jagan|chandrababu|revanth|hindu|muslim|christian|religion|pakistan|government is|politics|wrong (?:location|place|pin) on (?:google|maps)|google maps (?:is|shows) wrong)\b/i, reason: "Off-topic (politics / religion / not about this business)" },
];

const REPEAT_RE = /(.)\1{6,}/;

export function checkPolicy(r: PolicyInput): PolicyResult {
  if (r.rating > 2) return { verdict: "GENUINE", category: null, reasons: [] };
  const text = (r.comment ?? "").trim();
  if (text) {
    for (const rule of RULES) if (rule.re.test(text)) return { verdict: "RECOMMEND_REPORT", category: rule.cat, reasons: [rule.reason] };
    if (REPEAT_RE.test(text) || (text.length >= 8 && !/[aeiou\u0C00-\u0C7F\u0900-\u097F]/i.test(text)))
      return { verdict: "RECOMMEND_REPORT", category: "SPAM_FAKE", reasons: ["Gibberish / spam text"] };
    return { verdict: "GENUINE", category: null, reasons: [] };
  }
  // No text: only a coordinated burst of no-text low ratings from brand-new accounts is a clear fake signal.
  if ((r.sameDayLowRatings ?? 0) >= 2 && r.reviewerReviewCount != null && r.reviewerReviewCount <= 1)
    return { verdict: "RECOMMEND_REPORT", category: "SPAM_FAKE", reasons: [`Burst of ${(r.sameDayLowRatings ?? 0) + 1} no-text low ratings within 24h from new accounts`] };
  return { verdict: "GENUINE", category: null, reasons: [] };
}

export const POLICY_LABEL: Record<PolicyCategory, string> = {
  SPAM_FAKE: "Spam / fake",
  CONFLICT: "Conflict of interest",
  OFF_TOPIC: "Off-topic",
  PROFANITY: "Profanity / harassment",
  NEVER_VISITED: "Never visited",
};

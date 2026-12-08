/**
 * Heuristics for suspected fake / policy-violating reviews.
 * These only FLAG reviews for a human to report manually in Google —
 * TronX ORM never reports reviews automatically.
 * Never flags 4–5★ reviews (agency policy).
 */

export interface FakeSignalInput {
  rating: number;
  comment?: string | null;
  reviewerName: string;
  reviewerReviewCount?: number | null;
  reviewerPhotoUrl?: string | null;
  createTime: Date;
  /** Number of other ≤2★ reviews on the same location within ±24h */
  sameDayLowRatings?: number;
}

export interface FakeSignalResult {
  score: number; // 0–100
  reasons: string[];
  suspected: boolean;
}

export const FAKE_THRESHOLD = 50;

const COMPETITOR_RE = /\b(go to|try|visit|better (?:place|option) is|instead go)\b.{0,40}\b(restaurant|cafe|bar|hotel|venue)\b/i;
const LINK_RE = /(https?:\/\/|www\.|\.com\b|\.in\b)/i;
const PROFANITY_RE = /\b(fuck|shit|bastard|chutiya|bc|mc)\b/i;
const RANDOM_NAME_RE = /^[a-z]{1,3}\d{2,}$|^\d+$|^[^\p{L}]+$/iu;

export function scoreFakeReview(r: FakeSignalInput): FakeSignalResult {
  if (r.rating >= 4) return { score: 0, reasons: [], suspected: false };

  const reasons: string[] = [];
  let score = 0;
  const text = (r.comment ?? "").trim();
  const count = r.reviewerReviewCount ?? null;

  if (!text) {
    score += 25;
    reasons.push("No written comment");
  } else if (text.split(/\s+/).length <= 3) {
    score += 10;
    reasons.push("Very short, generic text");
  }
  if (count !== null && count <= 1) {
    score += 30;
    reasons.push("Reviewer has only 1 review");
  } else if (count !== null && count <= 3) {
    score += 10;
    reasons.push(`Reviewer has only ${count} reviews`);
  }
  if (!r.reviewerPhotoUrl) {
    score += 5;
    reasons.push("No profile photo");
  }
  if (r.rating === 1 && !text) {
    score += 10;
    reasons.push("1★ with no explanation");
  }
  if (RANDOM_NAME_RE.test(r.reviewerName.replace(/\s+/g, ""))) {
    score += 15;
    reasons.push("Random-looking reviewer name");
  }
  if ((r.sameDayLowRatings ?? 0) >= 2) {
    score += 20;
    reasons.push(`Burst: ${r.sameDayLowRatings} other low ratings within 24h`);
  }
  if (text && LINK_RE.test(text)) {
    score += 25;
    reasons.push("Contains a link");
  }
  if (text && COMPETITOR_RE.test(text)) {
    score += 25;
    reasons.push("Promotes another business");
  }
  if (text && PROFANITY_RE.test(text)) {
    score += 20;
    reasons.push("Abusive language");
  }

  score = Math.min(100, score);
  return { score, reasons, suspected: score >= FAKE_THRESHOLD };
}

/** Count other low ratings within 24h of each review (for burst detection). */
export function burstCounts(reviews: { id: string; rating: number; createTime: Date }[]): Map<string, number> {
  const low = reviews.filter((r) => r.rating <= 2).sort((a, b) => a.createTime.getTime() - b.createTime.getTime());
  const out = new Map<string, number>();
  for (const r of low) {
    const t = r.createTime.getTime();
    const n = low.filter((o) => o.id !== r.id && Math.abs(o.createTime.getTime() - t) <= 86_400_000).length;
    out.set(r.id, n);
  }
  return out;
}

/** Small lexicon-based sentiment scorer (no external API needed). */
const POS = "amazing awesome beautiful best brilliant clean cozy cosy courteous delicious excellent fantastic fresh friendly good great helpful hospitable lovely loved love nice perfect pleasant polite recommend recommended superb tasty wonderful yummy elegant prompt quick warm attentive enjoyed fabulous outstanding";
const NEG = "awful bad bland cold dirty disappointing disappointed disgusting expensive overpriced poor rude slow terrible worst horrible stale unhygienic noisy late raw burnt never waste worse pathetic smelly unprofessional ignored hair insect";
const POS_SET = new Set(POS.split(" "));
const NEG_SET = new Set(NEG.split(" "));
const NEGATORS = new Set(["not", "no", "never", "isn't", "wasn't", "didn't", "don't", "hardly"]);

export type Sentiment = "POSITIVE" | "NEUTRAL" | "NEGATIVE";

export function analyzeSentiment(comment: string | null | undefined, rating: number): { sentiment: Sentiment; score: number } {
  const ratingScore = (rating - 3) / 2; // -1..1
  let lex = 0;
  let hits = 0;
  const words = (comment ?? "").toLowerCase().match(/[\p{L}']+/gu) ?? [];
  words.forEach((w, i) => {
    const neg = i > 0 && NEGATORS.has(words[i - 1]);
    if (POS_SET.has(w)) {
      lex += neg ? -1 : 1;
      hits++;
    } else if (NEG_SET.has(w)) {
      lex += neg ? 0.5 : -1;
      hits++;
    }
  });
  const lexScore = hits ? lex / hits : 0;
  const score = Math.max(-1, Math.min(1, hits ? 0.6 * ratingScore + 0.4 * lexScore : ratingScore));
  const sentiment: Sentiment = score > 0.2 ? "POSITIVE" : score < -0.2 ? "NEGATIVE" : "NEUTRAL";
  return { sentiment, score: Math.round(score * 100) / 100 };
}

const STOPWORDS = new Set(
  "a an and are as at be been but by for from had has have he her here him his how i if in into is it its just me more most my no not of on or our out so some than that the their them then there these they this to too up us very was we were what when where which who will with would you your also really place food good great nice one all can get got went go visit visited came come time again even only staff".split(" "),
);

export function extractKeywords(comments: (string | null | undefined)[], limit = 20): { word: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const c of comments) {
    if (!c) continue;
    const seen = new Set<string>();
    for (const w of c.toLowerCase().match(/\p{L}{4,}/gu) ?? []) {
      if (STOPWORDS.has(w) || seen.has(w)) continue;
      seen.add(w);
      counts.set(w, (counts.get(w) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word, count]) => ({ word, count }));
}

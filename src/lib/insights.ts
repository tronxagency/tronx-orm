/**
 * "Where you're lacking": computed only from the client's real Google review text.
 * Negative = 1–2★. Times are IST, and reflect when the review was POSTED (Google
 * doesn't tell us the visit time).
 */
import { db } from "./db";
import { lexiconFor } from "./themes";

const IST = 330 * 60_000;
const DAY = 86_400_000;
const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const BANDS = [
  { key: "Morning (6am–12pm)", from: 6, to: 12 },
  { key: "Afternoon (12–5pm)", from: 12, to: 17 },
  { key: "Evening (5–9pm)", from: 17, to: 21 },
  { key: "Night (9pm–6am)", from: 21, to: 30 },
];

/** Problem-oriented themes every business shares (merged under the category lexicon). */
const COMMON: Record<string, string[]> = {
  "Staff behaviour": ["rude", "attitude", "arrogant", "unprofessional", "ignored", "misbehav", "behaviour", "behavior", "careless"],
  "Wait time": ["wait", "waiting", "waited", "delay", "late", "slow", "long time", "queue"],
  Cleanliness: ["dirty", "unhygien", "hygiene", "clean", "washroom", "toilet", "smell", "cockroach", "insect"],
  "Billing & charges": ["overcharg", "extra charge", "service charge", "hidden charge", "refund", "billing", "charged"],
  "Booking & management": ["booking", "reservation", "manager", "management", "no response", "not responding", "call"],
};

/** Plain-English action per theme, tailored by category. */
function actionFor(theme: string, category: string): string {
  const food = ["Restaurant", "Cafe", "Bar/Pub", "Brewery"].includes(category);
  const A: Record<string, string> = {
    "Staff behaviour": "Run a short service-etiquette refresher, make one floor manager responsible for checking on every unhappy guest, and recognise staff who are named positively.",
    Staff: "Brief the team on greeting and follow-up, and have a manager check on tables or customers who look unhappy before they leave.",
    "Wait time": food ? "Track order-to-table time at peak hours, add a runner or pre-prep popular items, and tell guests honest wait times upfront." : "Measure waiting times at peak hours, add staff at the busiest counters, and tell customers honest wait times upfront.",
    Waiting: "Use appointment slots with buffers, keep patients updated on delays, and add front-desk help at peak hours.",
    Cleanliness: "Put a visible cleaning checklist on washrooms and common areas with hourly sign-offs during peak times.",
    Hygiene: "Show visible sanitisation between clients (fresh towels, sterilised tools) and keep a cleaning log.",
    "Billing & charges": "Make prices, taxes and any service charge clear before ordering or billing, and give staff a simple script for explaining the bill.",
    Billing: "Speed up billing counters at peak times and make sure every charge is explained on the bill.",
    Price: "Highlight value options and explain portion sizes / what's included so guests feel the price is fair.",
    "Booking & management": "Answer calls and Google messages within a few hours, confirm every booking, and give guests one named contact.",
    Food: "Review the dishes named in complaints with the head chef, taste-check before service, and keep portion sizes consistent.",
    Taste: "Standardise recipes for the dishes guests mention and do a daily taste check before service.",
    Service: "Assign clear table sections, check back two minutes after food arrives, and fix issues on the spot.",
    Ambience: "Check lighting, seating comfort, temperature and noise at peak hours, and fix what guests mention.",
    Music: "Keep music volume comfortable for conversation and adjust it by time of day.",
    Drinks: "Check consistency of the drinks guests mention (recipe, temperature, serve time) with the bar team.",
    Parking: "Add clear parking signage or valet at peak hours, and mention parking options on the Google profile.",
    Crowd: "Add staff and billing counters at weekend peaks and manage entry/queue flow.",
    Stores: "Review stock and size availability for the items customers ask for most.",
    Offers: "Make offer terms clear at entry and billing so customers aren't surprised.",
    Collection: "Refresh the collection customers ask about, and train staff to suggest alternatives when something is out of stock.",
    Doctors: "Ensure doctors explain diagnosis and next steps clearly, and give patients a written summary.",
    Stylist: "Confirm the look with the client before starting (reference photo), and do a final check together.",
    Rooms: "Run a room-readiness checklist (AC, bathroom, linen, Wi-Fi) before every check-in.",
    Location: "Share clear directions and landmarks on the Google profile and booking confirmation.",
    Venue: "Walk the venue with the client before the event, and agree a written checklist of what's included.",
    Quality: "Find the exact items or services mentioned in complaints and set a quality check for them.",
  };
  return A[theme] ?? "Look at the reviews mentioning this, find the common cause with the team, and assign one owner to fix it.";
}

/** Category lexicon plus shared problem themes (skipping shared ones the category already covers). */
export function mergedLexicon(category: string): Record<string, string[]> {
  const cat = lexiconFor(category);
  const out: Record<string, string[]> = {};
  for (const [t, stems] of Object.entries(COMMON)) {
    const covered = t in cat || Object.values(cat).some((cs) => cs.filter((x) => stems.includes(x)).length >= 2);
    if (!covered) out[t] = stems;
  }
  return { ...out, ...cat };
}

const matches = (t: string, stem: string) =>
  stem.includes(" ") ? t.includes(stem) : new RegExp(`(^|[^a-z])${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(t);

const NEG_WORDS = /\b(bad|badly|worst|worse|terrible|horrible|poor|poorly|pathetic|awful|rude|slow|cold|stale|bland|tasteless|dirty|late|delay\w*|waited|waiting|wait time|long wait|overpriced|expensive|costly|pricey|disappoint\w*|average|below|mediocre|ordinary|undercooked|uncooked|overcooked|burnt|soggy|small|less|waste|issue\w*|problem\w*|complain\w*|unprofessional|misbehav\w*|ignor\w*|charg\w*|hidden|cheat\w*|scam|loud|noisy|cramped|congested|unhygien\w*|smell\w*|sick|fell ill|never|not|no|wasn'?t|didn'?t|don'?t|isn'?t|won'?t|hardly|lacking|lack)\b/i;
const POS_WORDS = /\b(good|great|nice|amazing|lovely|excellent|perfect|delicious|loved?|fantastic|wonderful|awesome|best|tasty|friendly|polite|beautiful|pleasant|super|fabulous|enjoyed|recommend)\b/i;

/** Negative sentiment: has a negative cue, or no positive cue at all (neutral "okay" complaints count as not positive). */
export function isNegativeSentence(s: string): boolean {
  if (NEG_WORDS.test(s)) return true;
  return !POS_WORDS.test(s);
}

/** Sentences that mention the theme AND read negative; null when the review only praises this theme. */
export function snippet(comment: string, stems: string[]): string | null {
  const sentences = comment.replace(/\s+/g, " ").split(/(?<=[.!?])\s+|\s*;\s*|\s+(?=but\b|however\b|although\b)/i).map((x) => x.trim()).filter(Boolean);
  const mentioning = sentences.filter((s) => stems.some((st) => matches(s.toLowerCase(), st)));
  const hit = mentioning.find(isNegativeSentence);
  if (!hit) return null;
  return hit.length > 180 ? `${hit.slice(0, 177)}…` : hit;
}

export interface InsightTheme { theme: string; count: number; last30: number; prev30: number; share: number; trend: "up" | "down" | "flat"; examples: string[]; action: string }

export async function computeInsights(clientId: string, category: string, locationId?: string | null, now = new Date()) {
  const locations = await db.location.findMany({ where: { clientId }, orderBy: { title: "asc" }, select: { id: true, title: true, address: true } });
  const loc = locationId ? locations.find((l) => l.id === locationId) ?? null : null;
  const locIds = loc ? [loc.id] : locations.map((l) => l.id);
  const since = new Date(now.getTime() - 90 * DAY);
  const rows = await db.review.findMany({
    where: { locationId: { in: locIds }, createTime: { gte: new Date(now.getTime() - 120 * DAY) } },
    select: { rating: true, comment: true, createTime: true, locationId: true, replyStatus: true },
    orderBy: { createTime: "desc" },
  });
  const r90 = rows.filter((r) => r.createTime >= since);
  const neg90 = r90.filter((r) => r.rating <= 2);
  const negText = neg90.filter((r) => r.comment && r.comment.trim().length > 3);

  // Themes in negative reviews
  const lex = mergedLexicon(category);
  const t30 = now.getTime() - 30 * DAY;
  const t60 = now.getTime() - 60 * DAY;
  const themes: InsightTheme[] = Object.entries(lex)
    .map(([theme, stems]) => {
      const hits = negText.filter((r) => stems.some((s) => matches(r.comment!.toLowerCase(), s)));
      const last30 = hits.filter((r) => r.createTime.getTime() >= t30).length;
      const prev30 = hits.filter((r) => r.createTime.getTime() >= t60 && r.createTime.getTime() < t30).length;
      return {
        theme,
        count: hits.length,
        last30,
        prev30,
        share: negText.length ? Math.round((hits.length / negText.length) * 100) : 0,
        trend: (last30 > prev30 ? "up" : last30 < prev30 ? "down" : "flat") as InsightTheme["trend"],
        examples: hits.map((r) => snippet(r.comment!, stems)).filter((x): x is string => !!x).slice(0, 2),
        action: actionFor(theme, category),
      };
    })
    .filter((t) => t.count > 0)
    .sort((a, b) => b.count - a.count || b.last30 - a.last30);

  // Locations
  const byLoc = locations
    .filter((l) => locIds.includes(l.id))
    .map((l) => {
      const all = r90.filter((r) => r.locationId === l.id);
      const neg = all.filter((r) => r.rating <= 2);
      return { id: l.id, title: l.title, reviews: all.length, negative: neg.length, rate: all.length ? Math.round((neg.length / all.length) * 100) : 0, unreplied: neg.filter((r) => r.replyStatus !== "POSTED").length };
    })
    .sort((a, b) => b.negative - a.negative);

  // Day of week / time of day (IST, review posting time)
  const istDate = (d: Date) => new Date(d.getTime() + IST);
  const dow = DOW.map((day, i) => {
    const all = r90.filter((r) => istDate(r.createTime).getUTCDay() === i);
    const neg = all.filter((r) => r.rating <= 2).length;
    return { day, reviews: all.length, negative: neg, rate: all.length ? Math.round((neg / all.length) * 100) : 0 };
  });
  const bands = BANDS.map((b) => {
    const inBand = (d: Date) => {
      let h = istDate(d).getUTCHours();
      if (h < 6) h += 24;
      return h >= b.from && h < b.to;
    };
    const all = r90.filter((r) => inBand(r.createTime));
    const neg = all.filter((r) => r.rating <= 2).length;
    return { band: b.key, reviews: all.length, negative: neg, rate: all.length ? Math.round((neg / all.length) * 100) : 0 };
  });
  const overallRate = r90.length ? Math.round((neg90.length / r90.length) * 100) : 0;
  const worstDay = [...dow].filter((d) => d.negative >= 3).sort((a, b) => b.rate - a.rate)[0] ?? null;
  const worstBand = [...bands].filter((d) => d.negative >= 3).sort((a, b) => b.rate - a.rate)[0] ?? null;

  // This month vs last month (IST calendar months)
  const ym = (d: Date) => istDate(d).toISOString().slice(0, 7);
  const curM = ym(now);
  const [y, m] = curM.split("-").map(Number);
  const prevM = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const stats = (k: string) => {
    const all = rows.filter((r) => ym(r.createTime) === k);
    const neg = all.filter((r) => r.rating <= 2);
    return {
      reviews: all.length,
      avg: all.length ? Math.round((all.reduce((s, r) => s + r.rating, 0) / all.length) * 100) / 100 : null,
      negative: neg.length,
      negRate: all.length ? Math.round((neg.length / all.length) * 100) : null,
      negReplied: neg.length ? Math.round((neg.filter((r) => r.replyStatus === "POSTED").length / neg.length) * 100) : null,
    };
  };
  const cur = stats(curM);
  const prev = stats(prevM);
  const themeMonth = (k: string) => {
    const negs = rows.filter((r) => ym(r.createTime) === k && r.rating <= 2 && r.comment);
    return Object.fromEntries(Object.entries(lex).map(([t, stems]) => [t, negs.filter((r) => stems.some((s) => matches(r.comment!.toLowerCase(), s))).length]));
  };
  const tc = themeMonth(curM);
  const tp = themeMonth(prevM);
  const improved: string[] = [];
  const worse: string[] = [];
  if (cur.avg != null && prev.avg != null && cur.avg > prev.avg) improved.push(`Average rating up from ${prev.avg} to ${cur.avg}`);
  if (cur.avg != null && prev.avg != null && cur.avg < prev.avg) worse.push(`Average rating down from ${prev.avg} to ${cur.avg}`);
  if (cur.negRate != null && prev.negRate != null && cur.negRate < prev.negRate) improved.push(`Share of 1–2★ reviews down from ${prev.negRate}% to ${cur.negRate}%`);
  if (cur.negRate != null && prev.negRate != null && cur.negRate > prev.negRate) worse.push(`Share of 1–2★ reviews up from ${prev.negRate}% to ${cur.negRate}%`);
  for (const t of Object.keys(lex)) {
    if ((tp[t] ?? 0) >= 2 && (tc[t] ?? 0) < tp[t]) improved.push(`Fewer complaints about ${t.toLowerCase()} (${tp[t]} → ${tc[t] ?? 0})`);
    if ((tc[t] ?? 0) >= 2 && (tc[t] ?? 0) > (tp[t] ?? 0)) worse.push(`More complaints about ${t.toLowerCase()} (${tp[t] ?? 0} → ${tc[t]})`);
  }

  // Top 3 problems: weight recent mentions higher
  const top3 = [...themes]
    .sort((a, b) => b.last30 * 2 + b.count - (a.last30 * 2 + a.count))
    .slice(0, 3)
    .map((t) => ({
      theme: t.theme,
      summary: `${t.theme}: mentioned in ${t.count} of ${negText.length} written 1–2★ reviews in the last 90 days${t.trend === "up" ? `, and rising (${t.prev30} → ${t.last30} in the last 30 days)` : t.trend === "down" ? `, now easing (${t.prev30} → ${t.last30} in the last 30 days)` : ""}.`,
      action: t.action,
      example: t.examples[0] ?? null,
    }));

  return {
    locations,
    location: loc,
    window: { from: since, to: now },
    totals: { reviews: r90.length, negative: neg90.length, negativeWithText: negText.length, negRate: overallRate, unrepliedNegative: neg90.filter((r) => r.replyStatus !== "POSTED").length },
    themes,
    byLocation: byLoc,
    dow,
    bands,
    worstDay,
    worstBand,
    months: { cur: { month: curM, ...cur }, prev: { month: prevM, ...prev } },
    improved: improved.slice(0, 5),
    worse: worse.slice(0, 5),
    top3,
  };
}

export type Insights = Awaited<ReturnType<typeof computeInsights>>;

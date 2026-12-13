/**
 * Human-sounding review replies without an LLM.
 *
 * Every reply: guest's first name, something specific they wrote, 2–4 sentences,
 * no emojis / discounts / star counts / phone numbers, client sign-off.
 * 1–2★: gentle, never repeats the reviewer's claims. Rating-only: asks for date, time, bill number.
 * Wording is picked from large phrase banks with a per-review seed, so two reviews
 * almost never get the same reply and the same review always gets the same draft.
 */
import { firstName, hasComment, type ReviewInput, type RuleInput } from "./reply-rules";

export interface ComposeInput extends ReviewInput {
  /** Stable id (review id / Google name) used as the variation seed */
  seed?: string;
}
export interface ComposeRule extends RuleInput {
  category?: string | null;
}

// ---------- seeded picking ---------------------------------------------------
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function picker(seed: string) {
  let x = hash(seed) || 1;
  const next = () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
  return <T,>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length) % arr.length];
}

// ---------- detail extraction --------------------------------------------------
export type DetailKind = "food" | "drink" | "staff" | "ambience" | "service" | "venue" | "product" | "care" | "stay" | "beauty" | "generic";
export interface Detail { text: string; kind: DetailKind }

const LEX: [DetailKind, string[]][] = [
  ["drink", ["filter coffee", "cold coffee", "craft beer", "beer", "cocktails", "cocktail", "mocktails", "mocktail", "coffee", "cappuccino", "latte", "matcha", "wine", "whisky", "shakes", "milkshake", "brews", "sangria", "tea", "chai", "drinks"]],
  ["food", ["chicken biryani", "mutton biryani", "biryani", "butter chicken", "paneer tikka", "dosa", "idli", "vada", "thali", "pizza", "pasta", "burger", "sushi", "dim sum", "momos", "kebabs", "kebab", "tandoori", "starters", "desserts", "dessert", "brownie", "cheesecake", "sourdough", "croissant", "breakfast", "brunch", "buffet", "mandi", "curry", "noodles", "fries", "wings", "nachos", "tacos", "seafood", "prawns", "fish", "pulao", "pesarattu", "gongura", "pickles", "sweets", "food"]],
  ["ambience", ["rooftop", "lake view", "city view", "skyline", "view", "ambience", "ambiance", "decor", "interiors", "interior", "vibe", "vibes", "atmosphere", "music", "live band", "dj", "lighting", "seating", "outdoor seating"]],
  ["service", ["hospitality", "service", "quick service", "presentation", "timely"]],
  ["venue", ["hall", "venue", "lawn", "banquet", "stage", "decoration", "catering", "convention", "parking", "space"]],
  ["product", ["collection", "collections", "sarees", "saree", "silk", "jewellery", "jewelry", "gold", "designs", "variety", "range", "fabric", "dress material", "kurtis", "lehengas", "brands", "shopping", "stores", "offers"]],
  ["care", ["treatment", "doctor", "doctors", "nurses", "nursing", "care", "consultation", "diagnosis", "surgery", "physiotherapy", "reception"]],
  ["stay", ["room", "rooms", "pool", "beach", "cottage", "stay", "breakfast spread", "housekeeping", "resort"]],
  ["beauty", ["haircut", "hair cut", "hair colour", "hair color", "hair spa", "facial", "makeup", "bridal makeup", "manicure", "pedicure", "massage", "spa", "styling", "keratin", "threading", "waxing"]],
];
const STAFF_PREFIX_RE = /\b(thanks to|thank you|special mention(?: to| for)?|shout ?out to|served by|attended by|kudos to|mr\.?|ms\.?|mrs\.?|dr\.?)\s+/gi;
const GENERIC_WORDS = new Set(["food", "drinks", "service", "space", "care", "stay", "shopping", "variety"]);
const NOT_NAMES = new Set(["The", "Team", "You", "Your", "All", "Everyone", "For", "Very", "Our", "This", "Staff", "Management", "Google", "Guys", "Them", "Him", "Her", "And", "Food", "Service"]);


/** The most specific thing the guest mentioned (dish, drink, staff name, view…). */
export function extractDetail(comment: string | null | undefined): Detail | null {
  if (!comment) return null;
  for (const m of comment.matchAll(STAFF_PREFIX_RE)) {
    const after = comment.slice(m.index! + m[0].length).match(/^([A-Z][a-z]{2,14})\b/);
    if (after && !NOT_NAMES.has(after[1])) {
      const isDoc = /^dr/i.test(m[1]);
      return { text: isDoc ? `Dr ${after[1]}` : after[1], kind: "staff" };
    }
  }
  const lower = comment.toLowerCase();
  let best: { text: string; kind: DetailKind; len: number } | null = null;
  for (const [kind, words] of LEX) {
    for (const w of words) {
      const m = new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).exec(lower);
      if (!m) continue;
      // Prefer longer, more specific phrases; generic words ("food", "drinks", "service") lose ties.
      const generic = GENERIC_WORDS.has(w);
      const score = w.length + (generic ? -20 : 0);
      if (!best || score > best.len) best = { text: w, kind, len: score };
    }
  }
  return best ? { text: best.text, kind: best.kind } : null;
}

/** A neutral topic word for low ratings (never the claim itself). */
export function topicOf(comment: string | null | undefined): string | null {
  if (!comment) return null;
  const l = comment.toLowerCase();
  const topics: [string, RegExp][] = [
    ["the wait times", /\b(wait|waiting|waited|delay|delayed|late|slow|took (?:so )?long)\b/],
    ["the service", /\b(service|served|waiter|staff|manager|behaviou?r|rude|attitude|ignored)\b/],
    ["the food", /\b(food|taste|dish|biryani|cold|stale|bland|oily|salty|undercooked|portion)\b/],
    ["the billing", /\b(bill|billing|charged|overcharg|price|pricing|expensive|cost|refund|payment)\b/],
    ["cleanliness", /\b(clean|dirty|hygien|washroom|toilet|smell|cockroach|insect)\b/],
    ["the booking", /\b(book|booking|reservation|table|appointment)\b/],
    ["parking", /\b(parking|valet)\b/],
    ["the noise levels", /\b(noise|noisy|loud)\b/],
    ["the treatment", /\b(doctor|treatment|nurse|hospital)\b/],
    ["the room", /\b(room|bed|bathroom|ac\b|air ?condition)\b/],
  ];
  for (const [t, re] of topics) if (re.test(l)) return t;
  return null;
}

// ---------- category flavour ---------------------------------------------------
type CatKey = "food" | "salon" | "mall" | "retail" | "care" | "hotel" | "venue" | "generic";
function catKey(category?: string | null): CatKey {
  switch (category) {
    case "Restaurant": case "Cafe": case "Bar/Pub": case "Brewery": return "food";
    case "Salon": return "salon";
    case "Shopping Mall": return "mall";
    case "Retail/Jewellery/Textiles": return "retail";
    case "Hospital/Clinic": return "care";
    case "Hotel/Resort": return "hotel";
    case "Event venue": return "venue";
    default: return "generic";
  }
}
const VISIT: Record<CatKey, string> = { food: "visit", salon: "appointment", mall: "visit", retail: "visit", care: "visit", hotel: "stay", venue: "event", generic: "visit" };

// Phrases starting with "~" are casual and skipped for formal tone.
const POS_DETAIL: Record<DetailKind, string[]> = {
  food: [
    "so glad the {d} won you over", "the kitchen will be thrilled to hear the {d} was a favourite", "~the {d} is something our chefs fuss over, so this made their day",
    "lovely to read that the {d} stood out for you", "it is wonderful to hear you enjoyed the {d}", "~happy to hear the {d} hit the spot",
  ],
  drink: [
    "glad the {d} hit the mark", "our bar team will be pleased the {d} landed so well", "~nice to hear the {d} was just right",
    "it is great to know you enjoyed the {d}", "the {d} is a team favourite too, so we are delighted you liked it",
  ],
  staff: [
    "{d} will be delighted to read this, and we have passed your words on", "we have shared your note with {d}, who will be very happy to see it",
    "it is lovely to hear {d} looked after you so well", "~{d} is going to be smiling all day after reading this",
  ],
  ambience: [
    "happy the {d} set the right mood for you", "we put a lot of care into the {d}, so this means a great deal", "lovely to hear the {d} added to your evening",
    "it is great to know the {d} made an impression",
  ],
  service: [
    "it is great to hear our {d} made your time easy", "we are glad the {d} felt warm and attentive", "thank you for noticing the {d}, the team works hard on it",
  ],
  venue: [
    "we are glad the {d} worked so well for your occasion", "lovely to hear the {d} came together the way you hoped", "thank you for the kind words about the {d}",
  ],
  product: [
    "so glad you liked our {d}", "it is lovely to hear the {d} caught your eye", "our team takes pride in the {d}, so this is great to read",
  ],
  care: [
    "we are grateful for your kind words about the {d}", "it is reassuring to hear the {d} made you feel looked after", "thank you for appreciating the {d}, it means a lot to the team",
  ],
  stay: [
    "so glad the {d} made your stay comfortable", "lovely to hear you enjoyed the {d}", "the team will be happy to know the {d} lived up to your hopes",
  ],
  beauty: [
    "so happy you loved your {d}", "it is lovely to hear the {d} turned out just the way you wanted", "~your stylist will be thrilled you liked the {d}",
  ],
  generic: [
    "thank you for the kind words about the {d}", "it is lovely to hear the {d} stood out for you", "we are really glad you mentioned the {d}",
  ],
};
const POS_GENERAL = [
  "thank you for such a warm note about your {v}", "it was a pleasure to read about your {v}", "we are really glad your {v} went so well",
  "~this made our day", "thank you for taking a moment to write about your {v}",
];
const POS_MIDDLE: Record<CatKey, string[]> = {
  food: ["Notes like yours are what keep the team at {b} going through a busy service.", "It is exactly the kind of evening we hope every guest has at {b}.", "~The whole crew at {b} read this together and loved it.", "We are glad {b} was part of your day."],
  salon: ["Seeing guests leave happy is the best part of our work at {b}.", "It is great to know your time at {b} felt relaxing.", "The team at {b} will be glad to hear this."],
  mall: ["We work to make every trip to {b} easy and enjoyable, so this is great to hear.", "It is good to know {b} made your shopping simple.", "The whole team at {b} will be happy to read this."],
  retail: ["Helping families find the right pick is what we love most at {b}.", "It is great to know your time at {b} was easy and enjoyable.", "The team at {b} will be very happy to read this."],
  care: ["Your trust in {b} means a lot to all of us.", "Our team at {b} is glad to have been part of your care.", "Messages like this mean a great deal to everyone at {b}."],
  hotel: ["We are glad {b} gave you the break you were looking for.", "It is lovely to know your time at {b} felt relaxed.", "The whole team at {b} will be happy to hear this."],
  venue: ["Being part of your celebration at {b} was a privilege.", "We are glad {b} helped make the day special.", "The team at {b} will be thrilled to read this."],
  generic: ["Your words mean a lot to the team at {b}.", "We are glad {b} could be part of your day.", "It is lovely to hear from you."],
};
const POS_CLOSE: Record<CatKey, string[]> = {
  food: ["Come by again soon, there is plenty more on the menu to try.", "~Do say hello to the team on your next visit.", "Hope to host you again soon.", "We will keep a table ready for your next visit."],
  salon: ["See you at your next appointment.", "We will look after you just as well next time.", "Hope to pamper you again soon."],
  mall: ["See you on your next shopping trip.", "Hope to see you again soon.", "We will be glad to welcome you on your next visit."],
  retail: ["Hope to help you again on your next visit.", "Do drop in when the new collection arrives.", "See you again soon."],
  care: ["Wishing you good health always.", "Take care and stay well.", "We wish you and your family the very best of health."],
  hotel: ["Hope to host you again soon.", "We will be glad to welcome you back for another stay.", "Until your next getaway."],
  venue: ["We would be happy to host your next occasion too.", "Wishing you many more celebrations.", "Hope to see you at the next one."],
  generic: ["Hope to see you again soon.", "Thank you once more.", "Wishing you a great week ahead."],
};
const MID_OPEN = [
  "thank you for sharing your thoughts on the {d}", "we appreciate you telling us about the {d}", "thanks for the honest note about the {d}",
];
const MID_BODY = [
  "We want every {v} to feel complete, and your note helps us see where we can do better.", "It is useful to hear what worked and what could be better, and the team has taken note.",
  "We have shared your thoughts with the team so the next {v} feels even better.",
];
const MID_CLOSE = ["We hope to give you a fuller experience next time.", "Next time, please let the team know in person and we will make it right on the spot.", "We would love another chance to impress you."];

const NEG_OPEN = [
  "we are sorry your {v} did not feel the way it should have", "thank you for telling us, and we are sorry this {v} fell short for you",
  "we are genuinely sorry to read this", "we are sorry your experience was not a happy one",
];
const NEG_TOPIC = [
  "We have shared your feedback on {t} with the team so it is looked into properly.", "Your note about {t} has gone straight to our manager.", "The team is reviewing {t} carefully after reading your note.",
];
const NEG_GENERAL = ["We take every guest's experience seriously and would like to understand what happened.", "This is not the experience we want anyone to have, and we would like to understand it better."];
const NEG_ASK = [
  "Please share the date, time and bill number of your {v} with us so we can look into it personally.",
  "Could you share the date, time and bill number of your {v}, so our manager can follow up with you directly?",
  "If you can share the date, time and bill number of your {v}, we will look into it right away.",
];
const RATING_ONLY_POS = [
  "thank you for rating {b}", "thanks for taking a moment to rate {b}", "we appreciate you rating your {v} at {b}",
];
const RATING_ONLY_ASK_POS = [
  "We would love to hear what stood out, so please share the date, time and bill number of your {v}.",
  "If you share the date, time and bill number of your {v}, we can pass your thanks to the right team.",
];
const RATING_ONLY_NEG = [
  "thank you for rating your {v} at {b}, and we are sorry it was not better", "we are sorry your {v} at {b} did not go well",
];

// ---------- formal clean-up ------------------------------------------------------
const CONTRACTIONS: [RegExp, string][] = [
  [/\bwe're\b/gi, "we are"], [/\bit's\b/gi, "it is"], [/\bdidn't\b/gi, "did not"], [/\bwe've\b/gi, "we have"], [/\bthey'd\b/gi, "they would"],
  [/\bthat's\b/gi, "that is"], [/\bthere's\b/gi, "there is"], [/\bwe'd\b/gi, "we would"], [/\bdon't\b/gi, "do not"], [/\bcan't\b/gi, "cannot"],
];
const formalize = (s: string) => CONTRACTIONS.reduce((t, [re, r]) => t.replace(re, r), s);

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Oktober - The Brewery" → "Oktober", "Dravida | South By Cravery" → "Dravida" (how staff actually say it). */
export function shortName(name: string): string {
  const s = name.split(/\s+[-|–·]\s+|\s*\(/)[0].trim();
  return s.length >= 3 ? s : name.trim();
}

/** Compose a reply. Pure + deterministic for a given seed. */
export function composeReply(review: ComposeInput, rule: ComposeRule): string {
  const seed = `${review.seed ?? ""}|${review.reviewerName}|${review.comment ?? ""}|${review.rating}`;
  const pick0 = picker(seed);
  const formal = rule.tone === "formal" || rule.tone === "warm-elegant";
  const concise = rule.tone === "concise";
  const pick = (arr: readonly string[]) => {
    const pool = formal ? arr.filter((s) => !s.startsWith("~")) : arr;
    return pick0(pool.length ? pool : arr).replace(/^~/, "");
  };
  const ck = catKey(rule.category);
  const v = VISIT[ck];
  const b = shortName(rule.businessName);
  const fn = firstName(review.reviewerName);
  const greet = fn ? `${formal ? "Dear" : pick(["Hi", "Hello", "Hi", "~Hey"])} ${fn},` : formal ? "Dear Guest," : "Hello,";
  const fill = (s: string, d = "", t = "") => s.replace(/\{d\}/g, d).replace(/\{v\}/g, v).replace(/\{b\}/g, b).replace(/\{t\}/g, t);
  const sentences: string[] = [];

  if (!hasComment(review)) {
    if (review.rating >= 3) {
      sentences.push(`${greet} ${fill(pick(RATING_ONLY_POS))}.`);
      sentences.push(fill(pick(RATING_ONLY_ASK_POS)));
    } else {
      sentences.push(`${greet} ${fill(pick(RATING_ONLY_NEG))}.`);
      sentences.push(fill(pick(NEG_ASK)));
    }
    if (!concise) sentences.push(review.rating >= 3 ? fill(pick(POS_CLOSE[ck])) : pick(["We would really like the chance to make this right.", "Your experience matters to us, and we want to put it right."]));
  } else if (review.rating >= 4) {
    const d = extractDetail(review.comment);
    const first = d ? fill(pick(POS_DETAIL[GENERIC_WORDS.has(d.text) ? "generic" : d.kind]), d.text) : fill(pick(POS_GENERAL));
    sentences.push(`${greet} ${first}.`);
    if (!concise) sentences.push(fill(pick(POS_MIDDLE[ck])));
    sentences.push(fill(pick(POS_CLOSE[ck])));
  } else if (review.rating === 3) {
    const d = extractDetail(review.comment);
    sentences.push(`${greet} ${fill(pick(MID_OPEN), d ? d.text : `your ${v}`)}.`);
    sentences.push(fill(pick(MID_BODY)));
    if (!concise) sentences.push(fill(pick(MID_CLOSE)));
  } else {
    const t = topicOf(review.comment);
    sentences.push(`${greet} ${fill(pick(NEG_OPEN))}.`);
    if (!concise) sentences.push(t ? fill(pick(NEG_TOPIC), "", t) : fill(pick(NEG_GENERAL)));
    sentences.push(fill(pick(NEG_ASK)));
  }

  let body = sentences.map((s, i) => (i === 0 ? s : cap(s))).join(" ");
  if (formal) body = formalize(body);
  // Fix "the the", "our the" from phrase/detail joins.
  body = body.replace(/\b(the|our) (the|our) /gi, "$1 ").replace(/\byour the /gi, "your ");
  return `${body}\n\n${rule.signOff}`;
}

import type { Category } from "./category";

/** Category-specific theme lexicons: theme → keyword stems (lower-case, matched as word prefixes). */
const FOOD = {
  Food: ["food", "dish", "biryani", "starter", "dessert", "menu", "portion", "curry", "pizza", "pasta", "dosa", "idli", "thali", "meal", "chicken", "mutton", "paneer", "veg"],
  Taste: ["taste", "tasty", "delicious", "flavour", "flavor", "yummy", "bland", "spicy", "salty", "authentic"],
  Service: ["service", "served", "serving", "quick", "slow service", "attentive", "order"],
  Ambience: ["ambience", "ambiance", "atmosphere", "vibe", "decor", "interior", "view", "seating", "rooftop", "lighting", "cozy", "cosy"],
  Staff: ["staff", "waiter", "manager", "team", "friendly", "rude", "courteous", "polite", "hospitality", "behaviour", "behavior"],
  Price: ["price", "pricey", "expensive", "cheap", "value", "worth", "overpriced", "cost", "bill", "affordable"],
  "Wait time": ["wait", "waiting", "delay", "late", "long time", "queue"],
  Music: ["music", "dj", "live band", "songs", "loud"],
};
const DRINKS = { Drinks: ["beer", "cocktail", "drink", "mocktail", "wine", "whisky", "brew", "pint", "coffee", "latte", "tea", "matcha", "shake"] };

const LEXICONS: Partial<Record<Category, Record<string, string[]>>> = {
  Restaurant: FOOD,
  Cafe: { ...FOOD, ...DRINKS },
  "Bar/Pub": { ...FOOD, ...DRINKS },
  Brewery: { ...FOOD, ...DRINKS },
  "Shopping Mall": {
    Parking: ["parking", "park", "valet"],
    Crowd: ["crowd", "crowded", "rush", "busy", "queue"],
    Stores: ["store", "shop", "brand", "collection", "variety", "range", "options", "stock"],
    Cleanliness: ["clean", "dirty", "hygiene", "washroom", "toilet", "restroom", "maintained"],
    Staff: ["staff", "salesman", "sales", "employee", "helpful", "rude", "polite", "courteous"],
    Offers: ["offer", "discount", "sale", "deal", "price", "cheap", "expensive", "value"],
    Billing: ["billing", "bill", "counter", "payment", "cashier"],
  },
  "Retail/Jewellery/Textiles": {
    Collection: ["collection", "design", "variety", "range", "saree", "silk", "jewel", "gold", "diamond", "pattern", "quality"],
    Staff: ["staff", "salesman", "sales", "helpful", "rude", "polite", "patient", "courteous"],
    Price: ["price", "rate", "making charge", "discount", "offer", "value", "expensive", "cheap"],
    Service: ["service", "delivery", "alteration", "exchange", "return"],
    Cleanliness: ["clean", "neat", "hygiene"],
    Parking: ["parking"],
  },
  "Hospital/Clinic": {
    Doctors: ["doctor", "dr ", "dr.", "surgeon", "consultant", "specialist", "treatment", "diagnosis", "surgery", "operation"],
    Staff: ["staff", "nurse", "nursing", "reception", "team", "caring", "polite", "rude"],
    Waiting: ["wait", "waiting", "delay", "appointment", "queue", "time"],
    Billing: ["bill", "billing", "charge", "cost", "expensive", "insurance", "payment", "money"],
    Cleanliness: ["clean", "hygiene", "hygienic", "dirty", "room", "ward"],
  },
  Salon: {
    Stylist: ["stylist", "haircut", "hair", "cut", "color", "colour", "makeup", "facial", "beautician", "artist"],
    Hygiene: ["hygiene", "clean", "hygienic", "sanitized", "dirty"],
    Service: ["service", "spa", "massage", "treatment", "appointment", "wait"],
    Price: ["price", "expensive", "cheap", "value", "worth", "offer", "package"],
    Staff: ["staff", "friendly", "rude", "polite", "professional"],
  },
  "Hotel/Resort": {
    Rooms: ["room", "bed", "bathroom", "pool", "cottage", "view"],
    Staff: ["staff", "reception", "service", "friendly", "rude", "hospitality"],
    Food: ["food", "breakfast", "restaurant", "buffet"],
    Cleanliness: ["clean", "dirty", "hygiene", "maintained"],
    Price: ["price", "value", "expensive", "worth", "tariff"],
    Location: ["location", "beach", "sea", "nature", "peaceful"],
  },
  "Event venue": {
    Venue: ["venue", "hall", "space", "decor", "decoration", "lawn", "ambience"],
    Food: ["food", "catering", "buffet", "taste", "menu"],
    Staff: ["staff", "team", "management", "service", "coordination"],
    Price: ["price", "value", "budget", "expensive", "worth"],
    Parking: ["parking"],
  },
};
const GENERIC = {
  Service: ["service", "served", "quick", "slow"],
  Staff: ["staff", "team", "friendly", "rude", "polite", "helpful"],
  Price: ["price", "value", "expensive", "cheap", "worth"],
  Quality: ["quality", "good", "excellent", "bad", "poor"],
  Cleanliness: ["clean", "dirty", "hygiene"],
};

export function lexiconFor(category: string): Record<string, string[]> {
  return LEXICONS[category as Category] ?? GENERIC;
}

export interface ThemeStat {
  theme: string;
  mentions: number;
  positive: number;
  negative: number;
  /** % of mentions in positive (4–5★) reviews */
  positivePct: number;
}

const matches = (text: string, stem: string) => {
  if (stem.includes(" ") || stem.endsWith(".")) return text.includes(stem);
  return new RegExp(`(^|[^a-z])${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(text);
};

/** Count theme mentions split by positive (4–5★) and negative (1–2★) reviews. */
export function computeThemes(reviews: { rating: number; comment: string | null }[], category: string): ThemeStat[] {
  const lex = lexiconFor(category);
  const out: ThemeStat[] = Object.keys(lex).map((theme) => ({ theme, mentions: 0, positive: 0, negative: 0, positivePct: 0 }));
  for (const r of reviews) {
    if (!r.comment) continue;
    const t = r.comment.toLowerCase();
    Object.entries(lex).forEach(([, stems], i) => {
      if (stems.some((s) => matches(t, s))) {
        out[i].mentions++;
        if (r.rating >= 4) out[i].positive++;
        else if (r.rating > 0 && r.rating <= 2) out[i].negative++;
      }
    });
  }
  for (const s of out) s.positivePct = s.mentions ? Math.round((s.positive / s.mentions) * 100) : 0;
  return out.filter((s) => s.mentions > 0).sort((a, b) => b.mentions - a.mentions);
}

/** Top praised / criticised themes. */
export function topThemes(stats: ThemeStat[], n = 4) {
  return {
    positive: [...stats].filter((s) => s.positive > 0).sort((a, b) => b.positive - a.positive).slice(0, n),
    negative: [...stats].filter((s) => s.negative > 0).sort((a, b) => b.negative - a.negative).slice(0, n),
  };
}

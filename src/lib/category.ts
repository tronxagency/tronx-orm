/** Business categories used for portals, lexicons and reporting. */
export const CATEGORIES = [
  "Restaurant",
  "Cafe",
  "Bar/Pub",
  "Brewery",
  "Shopping Mall",
  "Retail/Jewellery/Textiles",
  "Salon",
  "Hospital/Clinic",
  "Hotel/Resort",
  "Event venue",
  "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const isCategory = (v: unknown): v is Category => typeof v === "string" && (CATEGORIES as readonly string[]).includes(v);

// Ordered: first match wins (more specific first).
const RULES: [Category, RegExp][] = [
  // Not covered by a portal category (keeps them out of e.g. Retail via "shop").
  ["Other", /auto repair|car dealer|car repair|motors|vehicle|pilates|yoga|fitness|gym\b|sports club|pickleball|software|cleaning products/],
  ["Brewery", /brew(ery|pub|ing)|microbrew|craft beer|taproom/],
  ["Bar/Pub", /\b(bar|pub|lounge|night ?club|cocktail|wine bar|sports bar|tavern)\b|_bar\b|^bar_|:bar\b|night_club|cocktail_bar|lounge/],
  ["Cafe", /caf[eé]|coffee|bakery|patisserie|tea house|dessert|cake|matcha|sourdough|juice/],
  ["Hospital/Clinic", /hospital|clinic|medical|doctor|physician|surgeon|surgery|health|dental|dentist|pediatric|gynec|urolog|neuro|nephro|gastro|pulmon|critical care|diagnostic|pharmacy|emergency|aesthetic|dermatolog|wellness centre|wellness center/],
  ["Salon", /salon|spa\b|beauty|barber|hair|unisex|makeup|nail|grooming|parlou?r/],
  ["Hotel/Resort", /hotel|resort|lodge|motel|guest ?house|homestay|farm ?(house|stay)|beach resort|villa|inn\b/],
  ["Event venue", /banquet|convention|event|wedding|function hall|venue|caterer|catering|party hall/],
  ["Shopping Mall", /shopping (mall|center|centre)|shopping_mall|family mall|\bmall\b|department store|hypermarket|supermarket/],
  ["Retail/Jewellery/Textiles", /jewel|gold|diamond|silk|saree|sari|textile|cloth|apparel|fashion|boutique|garment|store|shop|showroom|retail/],
  ["Restaurant", /restaurant|kitchen|dhaba|biryani|food|eatery|diner|bistro|grill|tiffin|mess|thali|cuisine|culinary|meal|takeaway|delivery|caterer/],
];

/** Classify from GBP primary category (id like "gcid:brewpub" and/or display name). */
export function categoryFromGbp(gcid?: string | null, displayName?: string | null): Category | null {
  const s = `${gcid ?? ""} ${displayName ?? ""}`.toLowerCase().replace(/gcid:/g, "").replace(/_/g, " ");
  if (!s.trim()) return null;
  for (const [cat, re] of RULES) if (re.test(s)) return cat;
  return "Other";
}

/** Name-based fallback when GBP has no category. */
export function categoryFromName(name: string): Category {
  const s = name.toLowerCase();
  for (const [cat, re] of RULES) if (re.test(s)) return cat;
  return "Other";
}

/** GBP first, then name; "Other" from GBP falls back to the name if that is more specific. */
export function classify(gcid: string | null | undefined, displayName: string | null | undefined, name: string): { category: Category; source: "gbp" | "name" } {
  const g = categoryFromGbp(gcid, displayName);
  if (g && g !== "Other") return { category: g, source: "gbp" };
  const n = categoryFromName(name);
  if (g === "Other" && n === "Other") return { category: "Other", source: "gbp" };
  return { category: n, source: "name" };
}

/** Pick the most common category among a group's locations. */
export function dominantCategory(cats: Category[]): Category {
  const m = new Map<Category, number>();
  for (const c of cats) m.set(c, (m.get(c) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Other";
}

export const CATEGORY_LABELS: Record<Category, { place: string; customers: string }> = {
  Restaurant: { place: "restaurant", customers: "diners" },
  Cafe: { place: "cafe", customers: "guests" },
  "Bar/Pub": { place: "bar", customers: "guests" },
  Brewery: { place: "brewery", customers: "guests" },
  "Shopping Mall": { place: "mall", customers: "shoppers" },
  "Retail/Jewellery/Textiles": { place: "store", customers: "customers" },
  Salon: { place: "salon", customers: "clients" },
  "Hospital/Clinic": { place: "hospital", customers: "patients" },
  "Hotel/Resort": { place: "property", customers: "guests" },
  "Event venue": { place: "venue", customers: "guests" },
  Other: { place: "business", customers: "customers" },
};

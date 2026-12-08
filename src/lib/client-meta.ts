import { db } from "./db";
import { classify, dominantCategory, type Category } from "./category";

const PALETTE: Record<Category, string[]> = {
  Restaurant: ["#dc2626", "#ea580c", "#b91c1c"],
  Cafe: ["#92400e", "#b45309", "#78350f"],
  "Bar/Pub": ["#7c3aed", "#6d28d9", "#9333ea"],
  Brewery: ["#d97706", "#b45309", "#ca8a04"],
  "Shopping Mall": ["#0369a1", "#1d4ed8", "#0e7490"],
  "Retail/Jewellery/Textiles": ["#a16207", "#be185d", "#9d174d"],
  Salon: ["#db2777", "#c026d3", "#e11d48"],
  "Hospital/Clinic": ["#0d9488", "#0f766e", "#0284c7"],
  "Hotel/Resort": ["#0891b2", "#059669", "#0e7490"],
  "Event venue": ["#9333ea", "#c2410c", "#4f46e5"],
  Other: ["#475569", "#4f46e5", "#0f766e"],
};
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export const brandColorFor = (category: Category, name: string) => PALETTE[category][hash(name) % PALETTE[category].length];
export const DEFAULT_COLOR = "#7c3aed";

export function initials(name: string) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? words[0]?.[1] ?? "")).toUpperCase() || "?";
}

/** Auto-assign category (GBP primary category first, name fallback) unless set manually. */
export async function assignCategory(clientId: string) {
  const c = await db.client.findUniqueOrThrow({ where: { id: clientId }, include: { locations: { select: { primaryCategory: true, primaryCategoryName: true, title: true } } } });
  if (c.categorySource === "manual") return c.category;
  const per = c.locations.length ? c.locations.map((l) => classify(l.primaryCategory, l.primaryCategoryName, l.title || c.name)) : [classify(null, null, c.name)];
  const category = dominantCategory(per.map((p) => p.category));
  const source = per.some((p) => p.source === "gbp" && p.category === category) ? "gbp" : "name";
  await db.client.update({
    where: { id: c.id },
    data: { category, categorySource: source, ...(c.color === DEFAULT_COLOR ? { color: brandColorFor(category, c.name) } : {}) },
  });
  return category;
}

/**
 * Google Places API (New) — server-side only, key in GOOGLE_PLACES_API_KEY
 * (restricted to the Places API). Cost control:
 *  - rank checks use field mask "places.id" → Text Search Essentials (IDs Only), free
 *  - one competitor search per location per week (rating/userRatingCount → Enterprise SKU,
 *    ~410/month, inside Google's 1,000 free monthly calls)
 *  - coordinates fetched once per location (Place Details Essentials, free tier 10,000/month)
 */
export const PLACES_CONFIGURED = () => !!process.env.GOOGLE_PLACES_API_KEY;

export class PlacesError extends Error {
  constructor(message: string, public status: number, public reason?: string) {
    super(message);
  }
}

async function call<T>(url: string, init: RequestInit & { fieldMask: string }): Promise<T> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new PlacesError("Google Places API key is not configured", 0, "NOT_CONFIGURED");
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": init.fieldMask, ...(init.headers ?? {}) },
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as { error?: { message?: string; status?: string; details?: { reason?: string }[] } } & T;
  if (!res.ok) {
    const reason = j.error?.details?.find((d) => d.reason)?.reason ?? j.error?.status;
    throw new PlacesError(j.error?.message ?? `Places API HTTP ${res.status}`, res.status, reason);
  }
  return j;
}

export interface LatLng { latitude: number; longitude: number }
export interface PlaceHit { id: string; displayName?: { text: string }; rating?: number; userRatingCount?: number; location?: LatLng; primaryType?: string }

export async function placeLocation(placeId: string): Promise<LatLng | null> {
  const j = await call<{ location?: LatLng }>(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, { method: "GET", fieldMask: "location" });
  return j.location ?? null;
}

export async function textSearch(q: string, center: LatLng | null, opts: { fieldMask: string; radius?: number; pageSize?: number }): Promise<PlaceHit[]> {
  const body: Record<string, unknown> = { textQuery: q, pageSize: opts.pageSize ?? 20, languageCode: "en", regionCode: "IN" };
  if (center) body.locationBias = { circle: { center, radius: opts.radius ?? 3000 } };
  const j = await call<{ places?: PlaceHit[] }>("https://places.googleapis.com/v1/places:searchText", { method: "POST", body: JSON.stringify(body), fieldMask: opts.fieldMask });
  return j.places ?? [];
}

export function distanceM(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(b.latitude - a.latitude);
  const dLng = toR(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.latitude)) * Math.cos(toR(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

// ---------- keywords -----------------------------------------------------------
const CATEGORY_TERMS: Record<string, string[]> = {
  Brewery: ["brewery", "microbrewery", "pub"],
  "Bar/Pub": ["bar", "pub", "lounge bar"],
  Restaurant: ["restaurant", "family restaurant"],
  Cafe: ["cafe", "coffee shop"],
  Salon: ["salon", "unisex salon", "beauty parlour"],
  "Shopping Mall": ["shopping mall", "clothing store"],
  "Retail/Jewellery/Textiles": ["store"],
  "Hospital/Clinic": ["hospital", "clinic"],
  "Hotel/Resort": ["resort", "hotel"],
  "Event venue": ["function hall", "banquet hall", "convention centre"],
};
const STATES = /^(telangana|andhra pradesh|tamil nadu|karnataka|maharashtra|kerala|india|तेलंगाना|ap|ts)$/i;
const STREETY = /\d|\b(road|rd|street|st|plot|floor|lane|opp|opposite|near|beside|behind|cross|main|block|survey|sy|no\.?|h\.?no|building|tower|complex|colony|nagar road|c\/o)\b/i;

/** Area + city from a Google address, e.g. "…, Road No. 10, Jubilee Hills, Hyderabad, Telangana 500033". */
export function areaFromAddress(address: string | null | undefined): { area: string | null; city: string | null } {
  if (!address) return { area: null, city: null };
  const parts = address.split(",").map((p) => p.replace(/\b\d{6}\b/, "").trim()).filter(Boolean);
  while (parts.length && STATES.test(parts[parts.length - 1])) parts.pop();
  const city = parts.length ? parts[parts.length - 1] : null;
  let area: string | null = null;
  for (let i = parts.length - 2; i >= 0; i--) {
    if (!STREETY.test(parts[i]) && parts[i].length >= 3 && parts[i].length <= 30) {
      area = parts[i];
      break;
    }
  }
  return { area: area && area.toLowerCase() !== city?.toLowerCase() ? area : null, city };
}

export function rankKeywords(o: { category: string; primaryCategoryName?: string | null; address?: string | null; custom?: string | null }): string[] {
  if (o.custom?.trim()) return o.custom.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 5);
  const { area, city } = areaFromAddress(o.address);
  const primary = o.primaryCategoryName?.trim().toLowerCase();
  const terms = [...new Set([primary, ...(CATEGORY_TERMS[o.category] ?? [])].filter(Boolean) as string[])];
  const t1 = terms[0] ?? "business";
  const t2 = terms[1] ?? null;
  const place = area ?? city;
  const out = [
    place ? `${t1} in ${place}` : t1,
    place ? `best ${t1} in ${place}` : `best ${t1}`,
    `${t1} near me`,
    t2 ? (place ? `${t2} in ${place}` : t2) : null,
    area && city ? `${t1} in ${city}` : null,
  ].filter(Boolean) as string[];
  return [...new Set(out)].slice(0, 5);
}

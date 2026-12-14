/** Normalised shapes returned by the Google Business Profile service layer. */
export interface GbpAccount {
  name: string; // accounts/{accountId}
  accountName: string;
  type?: string;
}

export interface GbpLocation {
  name: string; // locations/{locationId}
  title: string;
  storeCode?: string;
  address?: string;
  mapsUri?: string;
  placeId?: string;
  primaryCategory?: string; // "categories/gcid:brewpub" or "gcid:brewpub"
  primaryCategoryName?: string;
}

export interface GbpReview {
  name: string; // accounts/{a}/locations/{l}/reviews/{r}
  reviewerName: string;
  reviewerPhotoUrl?: string;
  isAnonymous: boolean;
  rating: number; // 1–5 (0 if unspecified)
  comment?: string;
  createTime: Date;
  updateTime: Date;
  reply?: { comment: string; updateTime: Date };
}

export interface GbpClient {
  listAccounts(): Promise<GbpAccount[]>;
  listLocations(accountName: string): Promise<GbpLocation[]>;
  listReviews(accountName: string, locationName: string, opts?: { since?: Date | null; maxPages?: number; onTotals?: (t: { total?: number; avg?: number }) => void }): Promise<GbpReview[]>;
  /** Fresh read of one review (null when Google no longer has it). */
  getReview(reviewName: string): Promise<GbpReview | null>;
  updateReply(reviewName: string, comment: string): Promise<{ comment: string; updateTime: Date }>;
  deleteReply(reviewName: string): Promise<void>;
}

export const STAR_MAP: Record<string, number> = {
  STAR_RATING_UNSPECIFIED: 0,
  ONE: 1,
  TWO: 2,
  THREE: 3,
  FOUR: 4,
  FIVE: 5,
};

/** "accounts/123" → "123", "locations/456" → "456" */
export const resourceId = (name: string | null | undefined) => (name ?? "").split("/").pop() ?? "";

export function mapsLink(loc: { mapsUri?: string | null; placeId?: string | null }) {
  if (loc.mapsUri) return loc.mapsUri;
  if (loc.placeId) return `https://www.google.com/maps/place/?q=place_id:${loc.placeId}`;
  return "";
}

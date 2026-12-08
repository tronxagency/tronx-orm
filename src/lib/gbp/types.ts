/** Normalised shapes returned by the Google Business Profile service layer. */
export interface GbpAccount {
  name: string; // accounts/{accountId}
  accountName: string;
  type?: string;
}

export interface GbpLocation {
  name: string; // locations/{locationId}
  title: string;
  address?: string;
  mapsUri?: string;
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
  /** Not provided by the Google API; only demo data fills this. */
  reviewerReviewCount?: number;
}

export interface GbpClient {
  readonly mode: "google" | "demo";
  listAccounts(): Promise<GbpAccount[]>;
  listLocations(accountName: string): Promise<GbpLocation[]>;
  listReviews(accountName: string, locationName: string): Promise<GbpReview[]>;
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

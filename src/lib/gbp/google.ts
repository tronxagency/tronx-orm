import { decrypt } from "@/lib/crypto";
import { STAR_MAP, type GbpAccount, type GbpClient, type GbpLocation, type GbpReview } from "./types";

/**
 * Real Google Business Profile client.
 *  - Accounts:  mybusinessaccountmanagement v1
 *  - Locations: mybusinessbusinessinformation v1
 *  - Reviews:   mybusiness v4 (accounts/{a}/locations/{l}/reviews, updateReply)
 * Requires OAuth scope https://www.googleapis.com/auth/business.manage and
 * approved GBP API access for the Google Cloud project.
 */
const ACCOUNTS_API = "https://mybusinessaccountmanagement.googleapis.com/v1";
const INFO_API = "https://mybusinessbusinessinformation.googleapis.com/v1";
const V4_API = "https://mybusiness.googleapis.com/v4";

export class GoogleApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function exchangeRefreshToken(refreshToken: string): Promise<{ accessToken: string; expiresAt: number }> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.AUTH_GOOGLE_ID ?? "",
      client_secret: process.env.AUTH_GOOGLE_SECRET ?? "",
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const json = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!res.ok || !json.access_token) throw new GoogleApiError(json.error_description ?? json.error ?? "Token refresh failed", res.status);
  return { accessToken: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
}

function formatAddress(a?: { addressLines?: string[]; locality?: string; administrativeArea?: string; postalCode?: string }) {
  if (!a) return undefined;
  return [...(a.addressLines ?? []), a.locality, a.administrativeArea, a.postalCode].filter(Boolean).join(", ");
}

export class GoogleGbpClient implements GbpClient {
  private token?: { accessToken: string; expiresAt: number };

  constructor(private encryptedRefreshToken: string) {}

  private async accessToken() {
    if (!this.token || this.token.expiresAt - 60_000 < Date.now()) {
      this.token = await exchangeRefreshToken(decrypt(this.encryptedRefreshToken));
    }
    return this.token.accessToken;
  }

  private async call<T>(url: string, init: RequestInit = {}): Promise<T> {
    let res!: Response;
    // Retry rate limits / transient errors with exponential backoff (Google quota is per-minute).
    for (let attempt = 0; attempt < 5; attempt++) {
      res = await fetch(url, {
        ...init,
        headers: { Authorization: `Bearer ${await this.accessToken()}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
        cache: "no-store",
      });
      if (res.ok || !(res.status === 429 || res.status >= 500) || (init.method && init.method !== "GET")) break;
      const retryAfter = Number(res.headers.get("retry-after"));
      await new Promise((r) => setTimeout(r, (retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** attempt) + Math.random() * 500));
    }
    if (!res.ok) {
      const text = await res.text();
      let msg = text;
      try {
        msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? text;
      } catch {}
      throw new GoogleApiError(`Google API ${res.status}: ${msg}`, res.status);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  async listAccounts(): Promise<GbpAccount[]> {
    const out: GbpAccount[] = [];
    let pageToken = "";
    do {
      const r = await this.call<{ accounts?: GbpAccount[]; nextPageToken?: string }>(
        `${ACCOUNTS_API}/accounts?pageSize=20${pageToken ? `&pageToken=${pageToken}` : ""}`,
      );
      out.push(...(r.accounts ?? []));
      pageToken = r.nextPageToken ?? "";
    } while (pageToken);
    return out;
  }

  async listLocations(accountName: string): Promise<GbpLocation[]> {
    const out: GbpLocation[] = [];
    let pageToken = "";
    type Raw = { name: string; title: string; storeCode?: string; storefrontAddress?: Parameters<typeof formatAddress>[0]; metadata?: { mapsUri?: string; placeId?: string }; categories?: { primaryCategory?: { name?: string; displayName?: string } } };
    do {
      const r = await this.call<{ locations?: Raw[]; nextPageToken?: string }>(
        `${INFO_API}/${accountName}/locations?readMask=name,title,storeCode,storefrontAddress,metadata,categories&pageSize=100${pageToken ? `&pageToken=${pageToken}` : ""}`,
      );
      for (const l of r.locations ?? [])
        out.push({ name: l.name, title: l.title, storeCode: l.storeCode, address: formatAddress(l.storefrontAddress), mapsUri: l.metadata?.mapsUri, placeId: l.metadata?.placeId, primaryCategory: l.categories?.primaryCategory?.name, primaryCategoryName: l.categories?.primaryCategory?.displayName });
      pageToken = r.nextPageToken ?? "";
    } while (pageToken);
    return out;
  }

  /**
   * v4 reviews, newest-updated first, following nextPageToken. With `since`
   * (incremental sync) paging stops once a page reaches reviews older than it.
   */
  async listReviews(accountName: string, locationName: string, opts: { since?: Date | null; maxPages?: number; onTotals?: (t: { total?: number; avg?: number }) => void } = {}): Promise<GbpReview[]> {
    const maxPages = opts.maxPages ?? 100;
    type Raw = {
      name: string;
      reviewer?: { displayName?: string; profilePhotoUrl?: string; isAnonymous?: boolean };
      starRating?: string;
      comment?: string;
      createTime: string;
      updateTime: string;
      reviewReply?: { comment: string; updateTime: string };
    };
    const out: GbpReview[] = [];
    let pageToken = "";
    let pages = 0;
    do {
      const r = await this.call<{ reviews?: Raw[]; nextPageToken?: string; totalReviewCount?: number; averageRating?: number }>(
        `${V4_API}/${accountName}/${locationName}/reviews?pageSize=50&orderBy=updateTime%20desc${pageToken ? `&pageToken=${pageToken}` : ""}`,
      );
      if (pages === 0) opts.onTotals?.({ total: r.totalReviewCount, avg: r.averageRating });
      for (const x of r.reviews ?? []) {
        out.push({
          name: x.name,
          reviewerName: x.reviewer?.displayName ?? "A Google user",
          reviewerPhotoUrl: x.reviewer?.profilePhotoUrl,
          isAnonymous: !!x.reviewer?.isAnonymous,
          rating: STAR_MAP[x.starRating ?? ""] ?? 0,
          comment: x.comment,
          createTime: new Date(x.createTime),
          updateTime: new Date(x.updateTime),
          reply: x.reviewReply ? { comment: x.reviewReply.comment, updateTime: new Date(x.reviewReply.updateTime) } : undefined,
        });
      }
      pageToken = r.nextPageToken ?? "";
      pages++;
      const oldest = out.at(-1)?.updateTime;
      if (opts.since && oldest && oldest < opts.since) break;
    } while (pageToken && pages < maxPages);
    return out;
  }

  async getReview(reviewName: string): Promise<GbpReview | null> {
    type Raw = {
      name: string;
      reviewer?: { displayName?: string; profilePhotoUrl?: string; isAnonymous?: boolean };
      starRating?: string;
      comment?: string;
      createTime: string;
      updateTime: string;
      reviewReply?: { comment: string; updateTime: string };
    };
    try {
      const x = await this.call<Raw>(`${V4_API}/${reviewName}`);
      return {
        name: x.name,
        reviewerName: x.reviewer?.displayName ?? "A Google user",
        reviewerPhotoUrl: x.reviewer?.profilePhotoUrl,
        isAnonymous: !!x.reviewer?.isAnonymous,
        rating: STAR_MAP[x.starRating ?? ""] ?? 0,
        comment: x.comment,
        createTime: new Date(x.createTime),
        updateTime: new Date(x.updateTime),
        reply: x.reviewReply ? { comment: x.reviewReply.comment, updateTime: new Date(x.reviewReply.updateTime) } : undefined,
      };
    } catch (err) {
      if (err instanceof GoogleApiError && err.status === 404) return null;
      throw err;
    }
  }

  async updateReply(reviewName: string, comment: string) {
    const r = await this.call<{ comment: string; updateTime: string }>(`${V4_API}/${reviewName}/reply`, {
      method: "PUT",
      body: JSON.stringify({ comment }),
    });
    return { comment: r.comment, updateTime: new Date(r.updateTime) };
  }

  async deleteReply(reviewName: string) {
    await this.call(`${V4_API}/${reviewName}/reply`, { method: "DELETE" });
  }
}

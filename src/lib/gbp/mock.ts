import { db } from "@/lib/db";
import type { GbpAccount, GbpClient, GbpLocation, GbpReview } from "./types";
import { DEMO_NAMES, demoComment } from "./demo-content";

/**
 * DEMO mode client. Reads/writes only the local database and never calls
 * Google. Each sync may add a new clearly-labelled demo review so the
 * automation pipeline has something to process.
 */
export class MockGbpClient implements GbpClient {
  readonly mode = "demo" as const;

  async listAccounts(): Promise<GbpAccount[]> {
    return [{ name: "accounts/demo-tronx", accountName: "TRONX Demo Account (sample data)", type: "ORGANIZATION" }];
  }

  async listLocations(): Promise<GbpLocation[]> {
    return [{ name: `locations/demo-${Date.now()}`, title: "Demo Location (sample data)", address: "Hyderabad, Telangana" }];
  }

  async listReviews(accountName: string, locationName: string): Promise<GbpReview[]> {
    const loc = await db.location.findUnique({
      where: { googleAccountName_googleLocationName: { googleAccountName: accountName, googleLocationName: locationName } },
      include: { reviews: true },
    });
    if (!loc) return [];
    const existing: GbpReview[] = loc.reviews.map((r) => ({
      name: r.googleReviewName,
      reviewerName: r.reviewerName,
      reviewerPhotoUrl: r.reviewerPhotoUrl ?? undefined,
      isAnonymous: r.isAnonymous,
      rating: r.rating,
      comment: r.comment ?? undefined,
      createTime: r.createTime,
      updateTime: r.updateTime,
      reviewerReviewCount: r.reviewerReviewCount ?? undefined,
      reply: r.replyStatus === "POSTED" && r.replyText ? { comment: r.replyText, updateTime: r.replyTime ?? r.updateTime } : undefined,
    }));
    // ~50% chance of a fresh demo review per sync.
    if (Math.random() < 0.5) {
      const rating = [5, 5, 5, 4, 4, 3, 2, 1][Math.floor(Math.random() * 8)];
      const now = new Date();
      existing.push({
        name: `${accountName}/${locationName}/reviews/demo-${now.getTime()}`,
        reviewerName: DEMO_NAMES[Math.floor(Math.random() * DEMO_NAMES.length)],
        isAnonymous: false,
        rating,
        comment: Math.random() < 0.15 ? undefined : demoComment(rating, loc.title, Math.random),
        createTime: now,
        updateTime: now,
        reviewerReviewCount: Math.floor(Math.random() * 40) + 1,
      });
    }
    return existing;
  }

  async updateReply(_reviewName: string, comment: string) {
    return { comment, updateTime: new Date() };
  }

  async deleteReply() {}
}

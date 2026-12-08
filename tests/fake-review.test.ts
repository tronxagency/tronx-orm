import { describe, expect, it } from "vitest";
import { burstCounts, scoreFakeReview } from "../src/lib/fake-review";
import { analyzeSentiment, extractKeywords } from "../src/lib/sentiment";

const now = new Date("2026-12-01T10:00:00Z");

describe("scoreFakeReview", () => {
  it("flags no-text low rating from a 1-review profile with no photo", () => {
    const r = scoreFakeReview({ rating: 2, comment: "", reviewerName: "joseph allam", reviewerReviewCount: 1, createTime: now });
    expect(r.suspected).toBe(true);
    expect(r.reasons).toContain("Reviewer has only 1 review");
  });

  it("never flags 4–5★ reviews", () => {
    const r = scoreFakeReview({ rating: 5, comment: "", reviewerName: "x12", reviewerReviewCount: 1, createTime: now });
    expect(r).toEqual({ score: 0, reasons: [], suspected: false });
  });

  it("does not flag genuine detailed criticism from an established reviewer", () => {
    const r = scoreFakeReview({
      rating: 1,
      comment: "Prices were too high for the portion size and the starters came out cold after a 40 minute wait.",
      reviewerName: "Samikshya Thapa",
      reviewerReviewCount: 48,
      reviewerPhotoUrl: "https://example.com/p.jpg",
      createTime: now,
    });
    expect(r.suspected).toBe(false);
  });

  it("flags competitor promotion and links", () => {
    const r = scoreFakeReview({
      rating: 1,
      comment: "Worst. Instead go to the cafe next door www.example.com",
      reviewerName: "ab123",
      reviewerReviewCount: 2,
      createTime: now,
    });
    expect(r.suspected).toBe(true);
    expect(r.reasons).toEqual(expect.arrayContaining(["Contains a link", "Promotes another business", "Random-looking reviewer name"]));
  });

  it("burstCounts detects clustered low ratings", () => {
    const t = now.getTime();
    const counts = burstCounts([
      { id: "a", rating: 1, createTime: new Date(t) },
      { id: "b", rating: 1, createTime: new Date(t + 3600_000) },
      { id: "c", rating: 2, createTime: new Date(t + 7200_000) },
      { id: "d", rating: 5, createTime: new Date(t) },
      { id: "e", rating: 1, createTime: new Date(t + 10 * 86_400_000) },
    ]);
    expect(counts.get("a")).toBe(2);
    expect(counts.get("e")).toBe(0);
    expect(counts.has("d")).toBe(false);
  });
});

describe("sentiment", () => {
  it("scores positive and negative", () => {
    expect(analyzeSentiment("Amazing food and friendly staff", 5).sentiment).toBe("POSITIVE");
    expect(analyzeSentiment("Terrible service, cold food", 1).sentiment).toBe("NEGATIVE");
    expect(analyzeSentiment(null, 3).sentiment).toBe("NEUTRAL");
  });
  it("extracts keywords", () => {
    const k = extractKeywords(["Loved the biryani", "biryani was spicy", "ambience lovely"]);
    expect(k[0]).toEqual({ word: "biryani", count: 2 });
  });
});

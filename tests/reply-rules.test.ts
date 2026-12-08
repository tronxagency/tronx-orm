import { describe, expect, it } from "vitest";
import { firstName, sanitizeReply, splitSentences, templateReply, validateReply } from "../src/lib/reply-rules";

const rule = { tone: "friendly", signOff: "Team Native South", businessName: "Native South" };
const formal = { tone: "formal", signOff: "Warm regards, Team Mirabilis", businessName: "Mirabilis" };

describe("firstName", () => {
  it("extracts and title-cases", () => {
    expect(firstName("PRIYA reddy")).toBe("Priya");
    expect(firstName("  ravi   kumar ")).toBe("Ravi");
  });
  it("ignores generic names", () => {
    expect(firstName("A Google User")).toBeNull();
    expect(firstName("")).toBeNull();
    expect(firstName("J")).toBeNull();
  });
});

describe("templateReply", () => {
  it("5★ with comment uses name, a specific detail and the sign-off", () => {
    const review = { reviewerName: "Priya Reddy", rating: 5, comment: "Loved the filter coffee and the ambience!" };
    const text = templateReply(review, rule);
    expect(text).toContain("Priya");
    expect(text).toMatch(/ambience|filter coffee/);
    expect(text.endsWith("Team Native South")).toBe(true);
    expect(validateReply(text, review, rule)).toEqual({ ok: true, issues: [] });
  });

  it("no-comment rating asks for date, time and bill number", () => {
    const review = { reviewerName: "Arjun", rating: 2, comment: "" };
    const text = templateReply(review, rule);
    expect(text).toMatch(/date, time and bill number/);
    expect(validateReply(text, review, rule).ok).toBe(true);
  });

  it("1★ reply is gentle and does not repeat claims", () => {
    const review = { reviewerName: "Kiran", rating: 1, comment: "Found a hair in the biryani, rude staff" };
    const text = templateReply(review, rule);
    expect(text).not.toMatch(/hair/i);
    expect(text).not.toMatch(/rude/i);
    expect(text).toMatch(/sorry/i);
    expect(validateReply(text, review, rule).ok).toBe(true);
  });

  it("formal tone uses Dear and the formal sign-off", () => {
    const review = { reviewerName: "Meera Iyer", rating: 5, comment: "Exquisite desserts and gracious service" };
    const text = templateReply(review, formal);
    expect(text.startsWith("Dear Meera,")).toBe(true);
    expect(text.endsWith("Warm regards, Team Mirabilis")).toBe(true);
    expect(validateReply(text, review, formal).ok).toBe(true);
  });

  it("never mentions stars, discounts or phone numbers across ratings", () => {
    for (const rating of [1, 2, 3, 4, 5]) {
      const t = templateReply({ reviewerName: "Sam", rating, comment: "nice music" }, rule);
      expect(validateReply(t, { reviewerName: "Sam", rating, comment: "nice music" }, rule).issues).toEqual([]);
    }
  });
});

describe("validateReply", () => {
  const review = { reviewerName: "Priya", rating: 5, comment: "great dosa" };
  it("flags emojis, discounts, star counts and phone numbers", () => {
    const bad = "Hi Priya, thanks for the 5 star review 😊. Enjoy 20% off next time. Call 98480 12345.\n\nTeam Native South";
    const { ok, issues } = validateReply(bad, review, rule);
    expect(ok).toBe(false);
    expect(issues.join(" ")).toMatch(/emoji/);
    expect(issues.join(" ")).toMatch(/discount/);
    expect(issues.join(" ")).toMatch(/star/);
    expect(issues.join(" ")).toMatch(/phone/);
  });
  it("enforces 2–4 sentences and the first name", () => {
    const short = "Thanks a lot.\n\nTeam Native South";
    const res = validateReply(short, review, rule);
    expect(res.issues.some((i) => i.includes("2–4 sentences"))).toBe(true);
    expect(res.issues.some((i) => i.includes("first name"))).toBe(true);
  });
  it("sanitizeReply strips emojis", () => {
    expect(sanitizeReply("Thank you 🙏 so much")).toBe("Thank you so much");
  });
  it("splitSentences counts sentences", () => {
    expect(splitSentences("One. Two! Three?")).toHaveLength(3);
  });
});

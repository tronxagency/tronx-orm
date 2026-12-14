import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { snippet, isNegativeSentence } from "../src/lib/insights";
import { computeThemes, topThemes } from "../src/lib/themes";

describe("insights quotes for negative themes", () => {
  it("skips positive sentences that mention the theme", () => {
    expect(snippet("Service and waiters were good. The food was cold and tasteless.", ["waiter", "service", "staff"])).toBeNull();
    expect(snippet("Service and atmosphere is good!", ["ambience", "atmosphere"])).toBeNull();
  });
  it("picks the negative sentence that mentions the theme", () => {
    expect(snippet("Ambience is lovely but the service was very slow.", ["service"])).toBe("but the service was very slow.");
    expect(snippet("Food is below average in terms of taste, quality & quantity", ["taste", "food"])).toBe("Food is below average in terms of taste, quality & quantity");
    expect(isNegativeSentence("Service and waiters were good.")).toBe(false);
  });
});

describe("monthly report themes", () => {
  it("excludes 0-mention themes and sorts by mentions desc", () => {
    const t = computeThemes([{ rating: 5, comment: "Great food and tasty coffee" }, { rating: 5, comment: "Nice food" }, { rating: 4, comment: "Good ambience" }], "cafe");
    expect(t.every((x) => x.mentions > 0)).toBe(true);
    expect(t.map((x) => x.mentions)).toEqual([...t.map((x) => x.mentions)].sort((a, b) => b - a));
    expect(topThemes(t).positive.every((x) => x.positive > 0)).toBe(true);
  });
});

describe("portal copy", () => {
  it("rankings rating is formatted to 1 decimal", () => {
    expect(readFileSync("src/app/p/[slug]/rankings/page.tsx", "utf8")).toContain("l.googleAvgRating.toFixed(1)");
  });
  it("terms say once a day in the morning (IST)", () => {
    const s = readFileSync("src/app/p/[slug]/account/page.tsx", "utf8");
    expect(s).toContain("once a day in the morning (IST)");
    expect(s).not.toContain("10:41 AM IST");
  });
});

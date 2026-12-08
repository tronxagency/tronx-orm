import { describe, expect, it } from "vitest";
import { categoryFromGbp, categoryFromName, classify, dominantCategory } from "../src/lib/category";
import { computeThemes, topThemes } from "../src/lib/themes";
import { clientMayUsePortal } from "../src/lib/portal-rules";
import { monthly, lastMonths, istMonth } from "../src/lib/portal-data";

describe("category", () => {
  it("maps GBP primary categories", () => {
    expect(categoryFromGbp("categories/gcid:brewpub", "Brewpub")).toBe("Brewery");
    expect(categoryFromGbp("gcid:shopping_mall", "Shopping mall")).toBe("Shopping Mall");
    expect(categoryFromGbp("gcid:hospital", "Hospital")).toBe("Hospital/Clinic");
    expect(categoryFromGbp("gcid:beauty_salon", "Beauty salon")).toBe("Salon");
    expect(categoryFromGbp("gcid:jewelry_store", "Jewellery store")).toBe("Retail/Jewellery/Textiles");
    expect(categoryFromGbp("gcid:sari_store", "Sari store")).toBe("Retail/Jewellery/Textiles");
    expect(categoryFromGbp("gcid:cafe", "Cafe")).toBe("Cafe");
    expect(categoryFromGbp("gcid:bar", "Bar")).toBe("Bar/Pub");
    expect(categoryFromGbp("gcid:south_indian_restaurant", "South Indian restaurant")).toBe("Restaurant");
    expect(categoryFromGbp("gcid:resort_hotel", "Resort hotel")).toBe("Hotel/Resort");
    expect(categoryFromGbp("gcid:banquet_hall", "Banquet hall")).toBe("Event venue");
    expect(categoryFromGbp(null, null)).toBeNull();
  });
  it("falls back to the name", () => {
    expect(categoryFromName("Oktober - The Brewery")).toBe("Brewery");
    expect(categoryFromName("CMR Family Mall · Hyderabad")).toBe("Shopping Mall");
    expect(categoryFromName("Russh Super Speciality Hospital")).toBe("Hospital/Clinic");
    expect(categoryFromName("Naturals Salon · Warangal")).toBe("Salon");
    expect(categoryFromName("Amnesia Sky Bar")).toBe("Bar/Pub");
    expect(categoryFromName("Barbeque Nation")).not.toBe("Bar/Pub");
    expect(categoryFromName("Zzz")).toBe("Other");
    expect(classify(null, null, "Hops Brewing Co").category).toBe("Brewery");
    expect(classify("gcid:brewpub", "Brewpub", "Oktober").source).toBe("gbp");
    expect(dominantCategory(["Shopping Mall", "Shopping Mall", "Restaurant"])).toBe("Shopping Mall");
  });
});

describe("themes", () => {
  it("uses the category lexicon and splits praise / complaints", () => {
    const reviews = [
      { rating: 5, comment: "Amazing food and great ambience" },
      { rating: 1, comment: "Food was cold and the staff were rude, long wait" },
      { rating: 5, comment: "Lovely staff" },
      { rating: 4, comment: null },
    ];
    const t = computeThemes(reviews, "Restaurant");
    const food = t.find((x) => x.theme === "Food")!;
    expect(food).toMatchObject({ mentions: 2, positive: 1, negative: 1 });
    expect(t.find((x) => x.theme === "Wait time")?.negative).toBe(1);
    const top = topThemes(t);
    expect(top.negative.map((x) => x.theme)).toContain("Staff");
    const mall = computeThemes([{ rating: 2, comment: "No parking, very crowded" }], "Shopping Mall");
    expect(mall.map((x) => x.theme).sort()).toEqual(["Crowd", "Parking"]);
    const hosp = computeThemes([{ rating: 5, comment: "Dr. Rao and the nursing staff were caring" }], "Hospital/Clinic");
    expect(hosp.map((x) => x.theme)).toEqual(expect.arrayContaining(["Doctors", "Staff"]));
  });
});

describe("portal login scoping", () => {
  const a = { slug: "a", status: "ACTIVE" };
  it("only allows the client's own portal", () => {
    expect(clientMayUsePortal(a, null, "a")).toBe(true);
    expect(clientMayUsePortal(a, null, "b")).toBe(false);
    expect(clientMayUsePortal(a, null, "")).toBe(true);
    expect(clientMayUsePortal({ slug: "a", status: "DISABLED" }, null, "a")).toBe(false);
    // grouped member: group slug or own slug ok, others not
    expect(clientMayUsePortal({ slug: "m1", status: "MERGED" }, { slug: "brand", status: "ACTIVE" }, "brand")).toBe(true);
    expect(clientMayUsePortal({ slug: "m1", status: "MERGED" }, { slug: "brand", status: "ACTIVE" }, "m1")).toBe(true);
    expect(clientMayUsePortal({ slug: "m1", status: "MERGED" }, { slug: "brand", status: "ACTIVE" }, "other")).toBe(false);
    expect(clientMayUsePortal({ slug: "m1", status: "MERGED" }, { slug: "brand", status: "DISABLED" }, "brand")).toBe(false);
  });
});

describe("monthly trend", () => {
  it("buckets by IST month", () => {
    const months = lastMonths(2, new Date("2026-12-08T00:00:00Z"));
    expect(months).toEqual(["2026-11", "2026-12"]);
    // 30 Nov 20:00 UTC = 1 Dec 01:30 IST
    expect(istMonth(new Date("2026-11-30T20:00:00Z"))).toBe("2026-12");
    const t = monthly(
      [
        { createTime: new Date("2026-11-30T20:00:00Z"), rating: 5, replyStatus: "POSTED", replyTime: null, sentiment: "POSITIVE" },
        { createTime: new Date("2026-11-10T00:00:00Z"), rating: 1, replyStatus: "NONE", replyTime: null, sentiment: "NEGATIVE" },
      ],
      months,
    );
    expect(t[0]).toMatchObject({ month: "2026-11", count: 1, avgRating: 1, replyRate: 0, negative: 1 });
    expect(t[1]).toMatchObject({ month: "2026-12", count: 1, avgRating: 5, replyRate: 100, positive: 1 });
  });
});

describe("category edge cases", () => {
  it("keeps non-portal businesses in Other", () => {
    expect(categoryFromGbp("gcid:auto_repair_shop", "Auto repair shop")).toBe("Other");
    expect(categoryFromGbp("gcid:pilates_studio", "Pilates studio")).toBe("Other");
    expect(categoryFromGbp("gcid:emergency_care_service", "Emergency care service")).toBe("Hospital/Clinic");
    expect(categoryFromGbp("gcid:farm_stay", "Farm Stay")).toBe("Hotel/Resort");
    expect(categoryFromGbp("gcid:beauty_parlour", "Beauty Parlour")).toBe("Salon");
  });
});

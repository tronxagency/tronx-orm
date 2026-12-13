import { describe, expect, it } from "vitest";
import { composeReply, extractDetail, shortName } from "../src/lib/reply-composer";
import { firstName, splitSentences, stripSignOff, TEMPLATED_RE, validateReply, type ReviewInput, type RuleInput } from "../src/lib/reply-rules";
import { checkPolicy } from "../src/lib/policy-check";

const RULES: (RuleInput & { category: string })[] = [
  { tone: "friendly", signOff: "Team Oktober", businessName: "Oktober - The Brewery", category: "Brewery" },
  { tone: "formal", signOff: "Warm regards,\nTeam Mirabilis", businessName: "Mirabilis", category: "Bar/Pub" },
  { tone: "warm", signOff: "Team Naturals", businessName: "Naturals Salon Bachupally( VNR Vignan )", category: "Salon" },
  { tone: "concise", signOff: "Team CMR", businessName: "CMR Family Mall", category: "Shopping Mall" },
  { tone: "friendly", signOff: "Team Care", businessName: "Sunrise Hospital", category: "Hospital/Clinic" },
];
const REVIEWS: ReviewInput[] = [
  { seed: "1", reviewerName: "Ravi Kumar", rating: 5, comment: "Amazing craft beer and the chicken wings were superb. Special mention to Suresh!" },
  { seed: "2", reviewerName: "PRIYA S", rating: 5, comment: "Loved the rooftop view and the music" },
  { seed: "3", reviewerName: "anil", rating: 4, comment: "Good food, a bit pricey" },
  { seed: "4", reviewerName: "Meena Rao", rating: 3, comment: "Biryani was okay, service slow" },
  { seed: "5", reviewerName: "Karthik", rating: 1, comment: "Worst service, staff was rude and food was cold. Waited 1 hour." },
  { seed: "6", reviewerName: "A Google User", rating: 2, comment: "Dirty washrooms and overcharged us" },
  { seed: "7", reviewerName: "Sneha", rating: 5, comment: "" },
  { seed: "8", reviewerName: "Vikram", rating: 1, comment: null },
  { seed: "9", reviewerName: "Lakshmi", rating: 5, comment: "My haircut was perfect" },
];

describe("human-like reply composer", () => {
  for (const rule of RULES) {
    for (const r of REVIEWS) {
      it(`${rule.tone}/${rule.category} ${r.rating}★ "${(r.comment ?? "").slice(0, 20)}" passes every house rule`, () => {
        const text = composeReply(r, rule);
        const v = validateReply(text, r, rule);
        expect(v.issues).toEqual([]);
        const body = stripSignOff(text, rule.signOff);
        const n = splitSentences(body).length;
        expect(n).toBeGreaterThanOrEqual(2);
        expect(n).toBeLessThanOrEqual(4);
        expect(text.trim().endsWith(rule.signOff)).toBe(true);
        expect(text).not.toMatch(/[\p{Extended_Pictographic}]/u);
        expect(text).not.toMatch(/\b(discount|offer|coupon|% off|complimentary)\b/i);
        expect(text).not.toMatch(/\b\d\s?(star|★)|★|⭐/i);
        expect(text).not.toMatch(/\+?\d[\d\s-]{8,}\d/);
        expect(TEMPLATED_RE.test(text)).toBe(false);
        const fn = firstName(r.reviewerName);
        if (fn) expect(text).toContain(fn);
      });
    }
  }

  it("mentions something specific the guest wrote", () => {
    const rule = RULES[0];
    expect(composeReply(REVIEWS[0], rule)).toMatch(/Suresh|craft beer|wings/);
    expect(composeReply(REVIEWS[1], rule)).toMatch(/rooftop|view|music/);
    expect(composeReply(REVIEWS[3], rule)).toMatch(/biryani/);
    expect(composeReply(REVIEWS[8], RULES[2])).toMatch(/haircut/);
  });

  it("1–2★ replies are gentle and never repeat the reviewer's claims", () => {
    for (const rule of RULES) {
      for (const r of REVIEWS.filter((x) => x.rating <= 2)) {
        const t = composeReply(r, rule).toLowerCase();
        expect(t).toMatch(/sorry/);
        for (const claim of ["rude", "cold", "worst", "dirty", "overcharged", "1 hour"]) expect(t).not.toContain(claim);
        expect(t).not.toMatch(/you are right|our fault|we admit/);
      }
    }
    // the validator itself catches an echoed claim
    const bad = "Hi Karthik, we are sorry our staff was rude. Please share the date, time and bill number.\n\nTeam Oktober";
    expect(validateReply(bad, REVIEWS[4], RULES[0]).issues.join()).toMatch(/repeats the reviewer's claim/);
  });

  it("rating-only reviews ask for the date, time and bill number", () => {
    for (const rule of RULES) for (const r of [REVIEWS[6], REVIEWS[7]]) expect(composeReply(r, rule)).toMatch(/date, time and bill number/);
  });

  it("uses the client's sign-off, formal tone for Mirabilis", () => {
    const t = composeReply(REVIEWS[0], RULES[1]);
    expect(t.startsWith("Dear Ravi,")).toBe(true);
    expect(t.endsWith("Warm regards,\nTeam Mirabilis")).toBe(true);
    expect(t).not.toMatch(/\b(we're|it's|didn't|we've|that's)\b/i);
  });

  it("varies wording across reviews but is stable for the same review", () => {
    const rule = RULES[0];
    const names = ["Ravi", "Priya", "Arjun", "Sana", "Kiran", "Divya", "Rahul", "Neha", "Imran", "Pooja", "Varun", "Asha", "Teja", "Swathi", "Manoj", "Keerthi", "Aditya", "Bhavana", "Sai", "Harsha"];
    const replies = names.map((n, i) => composeReply({ seed: `rev-${i}`, reviewerName: n, rating: 5, comment: "Great food and lovely ambience" }, rule));
    const bodies = new Set(replies.map((t) => t.replace(/^\S+ \S+,/, "")));
    expect(bodies.size).toBeGreaterThanOrEqual(12);
    expect(composeReply(REVIEWS[0], rule)).toBe(composeReply(REVIEWS[0], rule));
  });

  it("short business names and detail extraction", () => {
    expect(shortName("Oktober - The Brewery")).toBe("Oktober");
    expect(shortName("Dravida | South By Cravery")).toBe("Dravida");
    expect(shortName("Mirabilis")).toBe("Mirabilis");
    expect(extractDetail("Thanks to Ravi for the help")).toEqual({ text: "Ravi", kind: "staff" });
    expect(extractDetail("treated by Dr. Rao, very kind")).toEqual({ text: "Dr Rao", kind: "staff" });
    expect(extractDetail("consulted dr Srinivas")).toEqual({ text: "Dr Srinivas", kind: "staff" });
    expect(extractDetail("the filter coffee was great")?.text).toBe("filter coffee");
  });
});

describe("1★ policy auto-check (clear violations only)", () => {
  const rec = (comment: string | null, extra: object = {}) => checkPolicy({ rating: 1, comment, ...extra });
  it("recommends reporting clear violations", () => {
    expect(rec("Never visited this place but heard it's bad").category).toBe("NEVER_VISITED");
    expect(rec("What a f***ing joke, bastard owner").category).toBe("PROFANITY");
    expect(rec("Visit www.cheapdeals.in for better food").category).toBe("SPAM_FAKE");
    expect(rec("Call me at 9876543210 for catering").category).toBe("SPAM_FAKE");
    expect(rec("I am an ex-employee, salary not paid for 3 months").category).toBe("CONFLICT");
    expect(rec("Vote for BJP, this government is useless").category).toBe("OFF_TOPIC");
    expect(rec("aaaaaaaaaaaaa").category).toBe("SPAM_FAKE");
    expect(rec(null, { sameDayLowRatings: 3, reviewerReviewCount: 1 }).category).toBe("SPAM_FAKE");
  });
  it("never recommends reporting genuine complaints or non-negative reviews", () => {
    for (const c of ["Food was cold and the waiter was rude", "Waited 45 minutes for a table, very disappointing", "Overpriced and the biryani was bland", "Washrooms were dirty", null, ""]) {
      expect(rec(c).verdict).toBe("GENUINE");
    }
    expect(checkPolicy({ rating: 3, comment: "never visited" }).verdict).toBe("GENUINE");
    // Real false positives seen on prod data must stay GENUINE
    for (const c of ["Worst place, please never go to that place.", "Very shitty food. Service and waiters were good.", "They were forcing us to pay service charge\nVery bad ............",
      "Worst service worst staff worst food yakkkkkkkk", "I took a gold loan scheme here", "you just run politics. Your pub wont run longer", "staff behaved rudely as she was wearing a mask, hurting hindu sentiments", "Nice saloon. But staff have a dont care attitude.mostly they show up late"]) {
      expect(rec(c).verdict, c).toBe("GENUINE");
    }
    expect(checkPolicy({ rating: 5, comment: "fuck yeah best place" }).verdict).toBe("GENUINE");
  });
});

describe("sign-off normalisation", () => {
  it("turns a one-line formal sign-off into two lines and back for inputs", async () => {
    const { normalizeSignOff, signOffForInput } = await import("../src/lib/reply-rules");
    expect(normalizeSignOff("Warm regards, Team Mirabilis")).toBe("Warm regards,\nTeam Mirabilis");
    expect(normalizeSignOff("Warm regards,Team Mirabilis")).toBe("Warm regards,\nTeam Mirabilis");
    expect(normalizeSignOff(" Team Oktober ")).toBe("Team Oktober");
    expect(signOffForInput("Warm regards,\nTeam Mirabilis")).toBe("Warm regards, Team Mirabilis");
  });
});

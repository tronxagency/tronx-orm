import { describe, expect, it } from "vitest";
import { afterFailure, generatePassword, hashPassword, isLocked, validateNewPassword, verifyPassword, MAX_FAILED_ATTEMPTS } from "../src/lib/passwords";
import { matchClient, parseCsv, rowsFromTable } from "../src/lib/login-import";
import { parseSeed } from "../src/lib/client-logins-seed";

describe("passwords", () => {
  it("hashes with bcrypt and verifies", async () => {
    const h = await hashPassword("Correct-Horse-9");
    expect(h).toMatch(/^\$2[aby]\$/);
    expect(h).not.toContain("Correct");
    expect(await verifyPassword("Correct-Horse-9", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
  });
  it("generates strong unique passwords", () => {
    const a = generatePassword();
    expect(a.length).toBeGreaterThanOrEqual(14);
    expect(validateNewPassword(a)).toBeNull();
    expect(generatePassword()).not.toBe(a);
  });
  it("validates new passwords", () => {
    expect(validateNewPassword("short1A")).toMatch(/10/);
    expect(validateNewPassword("alllowercase123")).toMatch(/upper/);
    expect(validateNewPassword("GoodPassw0rd!")).toBeNull();
  });
  it("locks after repeated failures", () => {
    let u = { failedAttempts: 0, lockedUntil: null as Date | null };
    for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) {
      u = afterFailure(u);
      expect(isLocked(u)).toBe(false);
    }
    u = afterFailure(u);
    expect(isLocked(u)).toBe(true);
    expect(isLocked(u, new Date(Date.now() + 16 * 60_000))).toBe(false);
  });
});

describe("login import", () => {
  it("parses CSV with quotes and the credentials sheet headers", () => {
    const t = parseCsv('Client,Login email,Password\n"Dravida | South By Cravery",Dravida@tronx-orm,\nNative South,nativesouth@tronx-orm,Abcdefghij1K\n');
    const { rows, errors } = rowsFromTable(t);
    expect(errors).toEqual([]);
    expect(rows).toEqual([
      { client: "Dravida | South By Cravery", login: "dravida@tronx-orm", password: undefined },
      { client: "Native South", login: "nativesouth@tronx-orm", password: "Abcdefghij1K" },
    ]);
  });
  it("accepts the exported credentials sheet header (extra columns ignored)", () => {
    const { rows } = rowsFromTable([["Client", "Location", "Login URL", "Login email (login ID)", "Password", "Client contact email (real)"], ["24 Roots", "Kokapet", "u", "24roots@tronx-orm", "pw", "a@b.c"]]);
    expect(rows[0]).toMatchObject({ client: "24 Roots", login: "24roots@tronx-orm", password: "pw" });
  });
  it("reports missing columns and incomplete rows", () => {
    expect(rowsFromTable([["a", "b"]]).errors[0]).toMatch(/Client/);
    expect(rowsFromTable([["Client", "Login email"], ["X", ""]]).errors[0]).toMatch(/Row 2/);
  });
  it("matches clients loosely", () => {
    const c = [{ id: "1", name: "Oktober - The Brewery" }, { id: "2", name: "24 Roots" }];
    expect(matchClient("oktober - the brewery", c)?.id).toBe("1");
    expect(matchClient("24roots", c)?.id).toBe("2");
    expect(matchClient("nope", c)).toBeUndefined();
  });
});

describe("login seed", () => {
  it("accepts only bcrypt hashes, JSON or base64", () => {
    const e = [{ client: "A", login: "a@x", passwordHash: "$2b$10$abcdefghijklmnopqrstuv" }, { client: "B", login: "b@x", passwordHash: "plain" }];
    expect(parseSeed(JSON.stringify(e))).toHaveLength(1);
    expect(parseSeed(Buffer.from(JSON.stringify(e)).toString("base64"))).toHaveLength(1);
    expect(parseSeed("garbage")).toEqual([]);
    expect(parseSeed(undefined)).toEqual([]);
  });
});

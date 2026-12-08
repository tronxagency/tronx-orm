import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";

const COST = 10;
// No look-alike characters (0/O, 1/l/I) so passwords survive being read out or typed.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const SYMBOLS = "@#%+=?";

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/** Strong random password: 16 chars, at least one upper, lower, digit and symbol. */
export function generatePassword(length = 16): string {
  const pick = (set: string) => set[randomInt(set.length)];
  const chars = [pick("ABCDEFGHJKLMNPQRSTUVWXYZ"), pick("abcdefghijkmnopqrstuvwxyz"), pick("23456789"), pick(SYMBOLS)];
  while (chars.length < length) chars.push(pick(ALPHABET));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export function validateNewPassword(pw: string): string | null {
  if (pw.length < 10) return "Password must be at least 10 characters.";
  if (pw.length > 128) return "Password is too long.";
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw)) return "Use upper-case, lower-case letters and a number.";
  return null;
}

/** Login IDs are matched case-insensitively and may be an email or a plain ID like nativesouth@tronx-orm. */
export function normalizeLogin(s: string): string {
  return s.trim().toLowerCase();
}

// ---- Brute-force lockout --------------------------------------------------
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

export function isLocked(u: { lockedUntil: Date | null }, now = new Date()): boolean {
  return !!u.lockedUntil && u.lockedUntil.getTime() > now.getTime();
}

/** State after a failed attempt: locks the account once the limit is reached. */
export function afterFailure(u: { failedAttempts: number }, now = new Date()) {
  const failedAttempts = u.failedAttempts + 1;
  if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
    return { failedAttempts: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) };
  }
  return { failedAttempts, lockedUntil: null as Date | null };
}

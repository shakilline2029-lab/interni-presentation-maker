// Server-side access lock.
//
// The shared 6-digit code lives ONLY here (server-only module — it is
// never imported by client code, so it never lands in the JS bundle).
// Before this, the code sat in lib/lock.ts and the unlock flag in
// sessionStorage: anyone opening devtools could read the code and set the
// flag, and the API never checked anything. Now the browser POSTs the code
// to /api/lock, and on success gets an httpOnly HMAC cookie; every data
// API requires that cookie.
//
// The HMAC key comes from the LOCK_SECRET env var (set on Vercel; never in
// the repo, which is public). Local dev falls back to a constant — fine
// for localhost, never used in production.

import { cookies } from "next/headers";
import { createHmac, createHash, timingSafeEqual } from "node:crypto";

/** The shared 6-digit app code (three 1s + three 3s). Server-only. */
export const APP_LOCK_CODE = "111333";

export const LOCK_COOKIE = "ipm_lock";
const LOCK_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

const LOCK_SECRET =
  process.env.LOCK_SECRET || "dev-only-fallback-change-in-production";

function lockCookieValue(): string {
  return createHmac("sha256", LOCK_SECRET).update("ipm-lock-v1").digest("hex");
}

export { lockCookieValue };

export function lockCookieOptions() {
  return {
    httpOnly: true,
    path: "/",
    sameSite: "lax" as const,
    secure: process.env.VERCEL === "1",
    maxAge: LOCK_MAX_AGE,
  };
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Bengali digits -> Latin digits, strip the rest, max 6 chars. */
export function normalizeLockCode(input: string): string {
  return [...(input || "")]
    .map((ch) => {
      const i = BN_DIGITS.indexOf(ch);
      return i >= 0 ? String(i) : ch;
    })
    .join("")
    .replace(/[^0-9]/g, "")
    .slice(0, 6);
}

/**
 * Constant-time code check: compare SHA-256 digests (always 32 bytes),
 * so neither the code nor its length leaks through timing.
 */
export function verifyLockCode(input: string): boolean {
  const a = createHash("sha256").update(normalizeLockCode(input)).digest();
  const b = createHash("sha256").update(APP_LOCK_CODE).digest();
  return timingSafeEqual(a, b);
}

/** True when the request carries a valid lock cookie. */
export async function isUnlocked(): Promise<boolean> {
  const value = (await cookies()).get(LOCK_COOKIE)?.value;
  if (!value) return false;
  const expected = lockCookieValue();
  if (value.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(value), Buffer.from(expected));
}

/**
 * Gate for data APIs: returns a 401 Response when the lock cookie is
 * missing/invalid, otherwise null (the caller proceeds).
 */
export async function requireLock(): Promise<Response | null> {
  if (await isUnlocked()) return null;
  return Response.json(
    { error: "অ্যাপটি খুলতে আগে ৬ সংখ্যার কোড লিখুন।" },
    { status: 401 }
  );
}

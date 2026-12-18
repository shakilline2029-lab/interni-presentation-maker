// Server-side admin gate.
//
// The admin PIN lives ONLY in the ADMIN_PIN env var (Vercel, encrypted)
// — never in the repo, which is public, and never shown in the UI.
// Local development (not on Vercel) falls back to a dev-only placeholder
// so the panel can be tested locally; on Vercel without ADMIN_PIN set,
// no PIN is accepted at all (fail closed).
// The browser POSTs the PIN to /api/admin/pin; on success it gets an
// httpOnly HMAC cookie. Wrong attempts are counted server-side
// (Blob-backed, so the count survives across serverless instances):
// five wrong attempts lock the admin lock for fifteen minutes.
// The HMAC key is LOCK_SECRET (the Vercel env var, never in the repo).
// (The shared app access code was removed on 2026-12-18 — students now
// enter with just their name; this admin gate is unchanged.)

import { cookies } from "next/headers";
import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { getAdminPinLock, saveAdminPinLock } from "./store";

const ADMIN_PIN =
  process.env.ADMIN_PIN || (process.env.VERCEL === "1" ? "" : "123456");

export const ADMIN_COOKIE = "ipm_admin";
const ADMIN_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

export const ADMIN_MAX_FAILURES = 5;
export const ADMIN_LOCK_MS = 15 * 60 * 1000; // 15 minutes

const LOCK_SECRET =
  process.env.LOCK_SECRET || "dev-only-fallback-change-in-production";

export function adminCookieValue(): string {
  return createHmac("sha256", LOCK_SECRET).update("ipm-admin-v1").digest("hex");
}

export function adminCookieOptions() {
  return {
    httpOnly: true,
    path: "/",
    sameSite: "lax" as const,
    secure: process.env.VERCEL === "1",
    maxAge: ADMIN_MAX_AGE,
  };
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Bengali digits -> Latin digits, strip the rest, max 6 chars. */
export function normalizeAdminPin(input: string): string {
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
 * Constant-time PIN check: compare SHA-256 digests (always 32 bytes),
 * so neither the PIN nor its length leaks through timing. With no PIN
 * configured (Vercel without the env var), nothing is accepted.
 */
export function verifyAdminPin(input: string): boolean {
  if (!ADMIN_PIN) return false;
  const a = createHash("sha256").update(normalizeAdminPin(input)).digest();
  const b = createHash("sha256").update(ADMIN_PIN).digest();
  return timingSafeEqual(a, b);
}

/** True when the request carries a valid admin cookie. */
export async function isAdmin(): Promise<boolean> {
  const value = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!value) return false;
  const expected = adminCookieValue();
  if (value.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(value), Buffer.from(expected));
}

/**
 * Gate for admin APIs: returns a 401 Response when the admin cookie is
 * missing/invalid, otherwise null (the caller proceeds).
 */
export async function requireAdmin(): Promise<Response | null> {
  if (await isAdmin()) return null;
  return Response.json(
    { error: "অ্যাডমিন প্যানেল খুলতে আগে পিন লিখুন।" },
    { status: 401 }
  );
}

/**
 * Check the brute-force lock. Returns the remaining lock time in
 * milliseconds (0 = not locked).
 */
export async function adminLockRemainingMs(): Promise<number> {
  const state = await getAdminPinLock();
  return Math.max(0, state.lockedUntil - Date.now());
}

/** Record one failed PIN attempt; locks for 15 minutes on the 5th. */
export async function recordAdminPinFailure(): Promise<number> {
  const state = await getAdminPinLock();
  const failures = state.failures + 1;
  const lockedUntil =
    failures >= ADMIN_MAX_FAILURES ? Date.now() + ADMIN_LOCK_MS : state.lockedUntil;
  await saveAdminPinLock({ failures, lockedUntil });
  return Math.max(0, lockedUntil - Date.now());
}

/** A correct PIN clears the failure counter. */
export async function clearAdminPinFailures(): Promise<void> {
  await saveAdminPinLock({ failures: 0, lockedUntil: 0 });
}

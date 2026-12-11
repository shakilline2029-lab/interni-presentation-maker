import { NextResponse } from "next/server";
import {
  LOCK_COOKIE,
  lockCookieOptions,
  lockCookieValue,
  verifyLockCode,
  isUnlocked,
} from "@/lib/lock-server";
import { checkRateLimit, clientIp, rateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET: is this browser already unlocked? (drives the lock screen). */
export async function GET() {
  return NextResponse.json({ unlocked: await isUnlocked() });
}

/**
 * POST { code }: verify the shared 6-digit code. Brute force is stopped
 * by a tight rate limit (5 tries per 10 minutes per IP — 6 digits is
 * 1,000,000 combinations). On success an httpOnly HMAC cookie is set;
 * the code itself never leaves the server.
 */
export async function POST(req: Request) {
  if (!checkRateLimit(`lock:${clientIp(req)}`, 5, 10 * 60 * 1000)) {
    return rateLimited();
  }
  const body = await req.json().catch(() => ({}));
  if (!verifyLockCode(String(body.code || ""))) {
    return NextResponse.json(
      { error: "ভুল কোড। সঠিক ৬ সংখ্যার কোড লিখুন।" },
      { status: 401 }
    );
  }
  const res = NextResponse.json({ unlocked: true });
  res.cookies.set(LOCK_COOKIE, lockCookieValue(), lockCookieOptions());
  return res;
}

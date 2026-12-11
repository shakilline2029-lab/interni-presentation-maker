import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE,
  adminCookieOptions,
  adminCookieValue,
  adminLockRemainingMs,
  clearAdminPinFailures,
  isAdmin,
  recordAdminPinFailure,
  verifyAdminPin,
} from "@/lib/admin-server";
import { logActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET: is this browser already admin-unlocked? */
export async function GET() {
  return NextResponse.json({ unlocked: await isAdmin() });
}

/**
 * POST { pin }: verify the admin PIN. Five wrong attempts lock the admin
 * lock for fifteen minutes. On success an httpOnly cookie is set and the
 * failure counter clears; every attempt (ok or not) is activity-logged.
 * The PIN value itself is never logged, returned or displayed.
 */
export async function POST(req: Request) {
  const lockedMs = await adminLockRemainingMs();
  if (lockedMs > 0) {
    const minutes = Math.max(1, Math.ceil(lockedMs / 60000));
    return NextResponse.json(
      {
        error: `অনেকবার ভুল পিন দেওয়া হয়েছে। ${minutes} মিনিট পর আবার চেষ্টা করুন।`,
        lockedMinutes: minutes,
      },
      { status: 429 }
    );
  }
  const body = await req.json().catch(() => ({}));
  if (!verifyAdminPin(String(body.pin || ""))) {
    const remaining = await recordAdminPinFailure();
    await logActivity(req, "admin_pin_failed");
    if (remaining > 0) {
      const minutes = Math.max(1, Math.ceil(remaining / 60000));
      return NextResponse.json(
        {
          error: `অনেকবার ভুল পিন দেওয়া হয়েছে। ${minutes} মিনিট পর আবার চেষ্টা করুন।`,
          lockedMinutes: minutes,
        },
        { status: 429 }
      );
    }
    return NextResponse.json(
      { error: "ভুল পিন। আবার চেষ্টা করুন।" },
      { status: 401 }
    );
  }
  await clearAdminPinFailures();
  await logActivity(req, "admin_open");
  const res = NextResponse.json({ unlocked: true });
  res.cookies.set(ADMIN_COOKIE, adminCookieValue(), adminCookieOptions());
  return res;
}

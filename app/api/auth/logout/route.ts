import { NextResponse } from "next/server";
import { clearSessionCookieOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Log out: clear the session cookie. */
export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set("ipm_session", "", clearSessionCookieOptions());
  return res;
}

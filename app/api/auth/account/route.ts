import { NextResponse } from "next/server";
import { clearSessionCookieOptions, sessionAccount } from "@/lib/auth";
import { deleteAccount } from "@/lib/store";
import { checkRateLimit, clientIp, rateLimited } from "@/lib/rate-limit";
import { requireLock } from "@/lib/lock-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Delete the logged-in account and all its presentations and photos. */
export async function DELETE(req: Request) {
  const locked = await requireLock();
  if (locked) return locked;
  if (!checkRateLimit(`delete-acct:${clientIp(req)}`, 5, 60 * 60 * 1000)) {
    return rateLimited();
  }
  const account = await sessionAccount();
  if (!account) {
    return NextResponse.json({ error: "লগইন করা নেই।" }, { status: 401 });
  }
  await deleteAccount(account.id);
  const res = NextResponse.json({ ok: true });
  res.cookies.set("ipm_session", "", clearSessionCookieOptions());
  return res;
}

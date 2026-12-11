import { NextResponse } from "next/server";
import { clearSessionCookieOptions, sessionAccount } from "@/lib/auth";
import { deleteAccount } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Delete the logged-in account and all its presentations and photos. */
export async function DELETE() {
  const account = await sessionAccount();
  if (!account) {
    return NextResponse.json({ error: "লগইন করা নেই।" }, { status: 401 });
  }
  await deleteAccount(account.id);
  const res = NextResponse.json({ ok: true });
  res.cookies.set("ipm_session", "", clearSessionCookieOptions());
  return res;
}

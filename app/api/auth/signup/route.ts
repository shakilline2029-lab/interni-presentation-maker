import { NextResponse } from "next/server";
import { getAccountByName, saveAccount, newId } from "@/lib/store";
import { sessionCookieOptions, sessionCookieValue } from "@/lib/auth";
import { normalizeAccountName } from "@/lib/types";
import { cleanText, LIMITS } from "@/lib/validate";
import { checkRateLimit, clientIp, rateLimited } from "@/lib/rate-limit";
import { requireLock } from "@/lib/lock-server";
import { logActivity } from "@/lib/activity";
import { randomUUID } from "node:crypto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Enter with just a name. Body: { name }.
 * A new name creates an account; an existing name continues that account
 * (the same name gets back its earlier work). No number of any kind.
 *
 * Hardening: the app lock must be passed first; signups are rate-limited
 * (no account-spam flooding the store); the name is stripped of markup
 * and capped at 80 characters.
 */
export async function POST(req: Request) {
  const locked = await requireLock();
  if (locked) return locked;
  if (!checkRateLimit(`signup:${clientIp(req)}`, 10, 60 * 60 * 1000)) {
    return rateLimited();
  }
  const body = await req.json().catch(() => ({}));
  const name = cleanText(normalizeAccountName(String(body.name || "")), LIMITS.name);
  if (!name) {
    return NextResponse.json({ error: "আপনার নাম লিখুন।" }, { status: 400 });
  }
  const existing = await getAccountByName(name);
  if (existing) {
    // Continue as that account: rotate the session token.
    existing.token = randomUUID();
    await saveAccount(existing);
    const res = NextResponse.json(
      { account: { id: existing.id, name: existing.name }, existed: true },
      { status: 200 }
    );
    res.cookies.set("ipm_session", sessionCookieValue(existing), sessionCookieOptions());
    return res;
  }
  const account = {
    id: newId(),
    name,
    token: randomUUID(),
    createdAt: new Date().toISOString(),
  };
  await saveAccount(account);
  await logActivity(req, "account_created", { name, accountId: account.id });
  const res = NextResponse.json(
    { account: { id: account.id, name: account.name }, existed: false },
    { status: 201 }
  );
  res.cookies.set("ipm_session", sessionCookieValue(account), sessionCookieOptions());
  return res;
}

// Session handling for accounts.
//
// The login cookie is "<accountId>.<random token>" — the token is stored on
// the account record server-side, so a cookie alone is not enough to forge a
// session. No passwords, no numbers: an account is just a name.

import { cookies } from "next/headers";
import { getAccount } from "./store";
import type { Account } from "./types";

export const SESSION_COOKIE = "ipm_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export async function sessionAccount(): Promise<Account | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!value) return null;
  const [id, token] = value.split(".");
  if (!id || !token) return null;
  const account = await getAccount(id);
  return account && account.token === token ? account : null;
}

export function sessionCookieValue(account: Account): string {
  return `${account.id}.${account.token}`;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    path: "/",
    sameSite: "lax" as const,
    // On Vercel (HTTPS) the cookie must never travel over plain HTTP.
    secure: process.env.VERCEL === "1",
    maxAge: MAX_AGE,
  };
}

export function clearSessionCookieOptions() {
  return {
    httpOnly: true,
    path: "/",
    sameSite: "lax" as const,
    secure: process.env.VERCEL === "1",
    maxAge: 0,
  };
}

import { NextResponse } from "next/server";
import { sessionAccount } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Current logged-in account, or null. */
export async function GET() {
  const account = await sessionAccount();
  if (!account) return NextResponse.json({ account: null });
  return NextResponse.json({
    account: { id: account.id, name: account.name },
  });
}

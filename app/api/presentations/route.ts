import { NextResponse } from "next/server";
import { blankPresentation } from "@/lib/types";
import { listAccounts, listPresentations, savePresentation, newId, storageReady } from "@/lib/store";
import { sessionAccount } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET: the logged-in account's own presentations ("mine") plus every
 * submitted presentation from all accounts ("submitted", the admin view —
 * each carries the submitting account's name, and the file is tracked by
 * the student's name + roll number).
 * Legacy presentations (accountId null) appear in neither list; they keep
 * working when opened directly and are claimed by the first account that
 * saves them.
 */
export async function GET() {
  const me = await sessionAccount();
  if (!me) {
    return NextResponse.json({ error: "লগইন করুন।" }, { status: 401 });
  }
  try {
    const items = await listPresentations();
    const accounts = await listAccounts();
    const accountOf = (accountId: string | null) => {
      const a = accounts.find((x) => x.id === accountId);
      return a ? { name: a.name } : null;
    };
    const mine = items.filter((p) => p.accountId === me.id);
    const submitted = items
      .filter((p) => p.status === "submitted")
      .map((p) => ({ ...p, account: accountOf(p.accountId) }));
    return NextResponse.json({ presentations: mine, mine, submitted });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "তালিকা পড়া যায়নি।" }, { status: 500 });
  }
}

export async function POST() {
  const me = await sessionAccount();
  if (!me) {
    return NextResponse.json({ error: "লগইন করুন।" }, { status: 401 });
  }
  if (!storageReady) {
    return NextResponse.json(
      { error: "সার্ভার স্টোরেজ সেট করা হয়নি। অ্যাডমিনকে জানান।" },
      { status: 503 }
    );
  }
  const p = blankPresentation();
  p.id = newId();
  p.accountId = me.id;
  p.studentName = me.name;
  await savePresentation(p);
  return NextResponse.json({ presentation: p }, { status: 201 });
}

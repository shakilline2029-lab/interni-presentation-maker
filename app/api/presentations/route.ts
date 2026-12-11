import { NextResponse } from "next/server";
import { blankPresentation, filledUnitCount, photoCount, sectionCount } from "@/lib/types";
import { listAccounts, listPresentations, savePresentation, newId, storageReady } from "@/lib/store";
import { sessionAccount } from "@/lib/auth";
import { checkRateLimit, clientIp, rateLimited } from "@/lib/rate-limit";
import { requireLock } from "@/lib/lock-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET: the logged-in account's own presentations ("mine", full data) plus
 * a SUMMARY of every submitted presentation ("submitted", the tracking
 * board — name, roll, session and counts only). The summary deliberately
 * carries no units, sections or photo URLs: before this, any logged-in
 * student received every other student's complete submission and could
 * open it in full. The admin reviews submissions server-side.
 * Legacy presentations (accountId null) appear in neither list; they keep
 * working when opened directly and are claimed by the first account that
 * saves them.
 */
export async function GET(req: Request) {
  const locked = await requireLock();
  if (locked) return locked;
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
      .map((p) => ({
        id: p.id,
        studentName: p.studentName,
        roll: p.roll,
        session: p.session,
        status: p.status,
        updatedAt: p.updatedAt,
        filledUnits: filledUnitCount(p),
        sections: sectionCount(p),
        photos: photoCount(p),
        account: accountOf(p.accountId),
      }));
    return NextResponse.json({ presentations: mine, mine, submitted });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "তালিকা পড়া যায়নি।" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const locked = await requireLock();
  if (locked) return locked;
  if (!checkRateLimit(`create:${clientIp(req)}`, 20, 60 * 60 * 1000)) {
    return rateLimited();
  }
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

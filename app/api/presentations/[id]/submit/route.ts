import { NextResponse } from "next/server";
import { getPresentation, savePresentation, storageReady } from "@/lib/store";
import { sessionAccount } from "@/lib/auth";
import { filledUnitCount, MIN_FILLED_UNITS, sectionSlides, toBengaliDigits } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Mark a presentation as submitted (জমা দিন). */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!storageReady) {
    return NextResponse.json(
      { error: "সার্ভার স্টোরেজ সেট করা হয়নি। অ্যাডমিনকে জানান।" },
      { status: 503 }
    );
  }
  const { id } = await ctx.params;
  const p = await getPresentation(id);
  if (!p) return NextResponse.json({ error: "পাওয়া যায়নি।" }, { status: 404 });
  const me = await sessionAccount();
  const meId = me ? me.id : null;
  if (!(meId && (p.accountId === null || p.accountId === meId))) {
    return NextResponse.json({ error: "এই প্রেজেন্টেশনটি আপনার নয়।" }, { status: 403 });
  }
  if (!p.studentName.trim()) {
    return NextResponse.json({ error: "আগে শিক্ষার্থীর নাম লিখুন।" }, { status: 400 });
  }
  // Every file is tracked by name + roll, so a submission without a roll
  // cannot be identified later. And a submission with barely any work is
  // not acceptable at all — missing 2–3 units is fine, but fewer than
  // MIN_FILLED_UNITS units done means the student must go back and
  // complete more first.
  if (!p.roll.trim()) {
    return NextResponse.json({ error: "আগে রোল নম্বর লিখুন।" }, { status: 400 });
  }
  const filled = filledUnitCount(p);
  if (sectionSlides(p).length === 0 || filled < MIN_FILLED_UNITS) {
    return NextResponse.json(
      {
        error: `কমপক্ষে ${toBengaliDigits(String(MIN_FILLED_UNITS))}টি ইউনিটে কাজ থাকতে হবে — এখন ${toBengaliDigits(String(filled))}টি ইউনিটে কাজ আছে। আরও ইউনিটে কাজ যোগ করে আবার জমা দিন।`,
      },
      { status: 400 }
    );
  }
  p.status = "submitted";
  await savePresentation(p);
  return NextResponse.json({ presentation: p });
}

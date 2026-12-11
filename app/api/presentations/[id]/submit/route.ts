import { NextResponse } from "next/server";
import { getPresentation, listPresentations, savePresentation, storageReady } from "@/lib/store";
import { sessionAccount } from "@/lib/auth";
import { filledUnitCount, MIN_FILLED_UNITS, normalizeRoll, sectionSlides, toBengaliDigits } from "@/lib/types";
import { checkRateLimit, clientIp, rateLimited } from "@/lib/rate-limit";
import { requireLock } from "@/lib/lock-server";
import { logActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Mark a presentation as submitted (জমা দিন). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const locked = await requireLock();
  if (locked) return locked;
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
  if (!checkRateLimit(`submit:${id}:${clientIp(req)}`, 10, 60 * 60 * 1000)) {
    return rateLimited();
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
  // ONE SUBMISSION PER ROLL NUMBER (server-enforced): a roll number may
  // have only one submitted presentation. Drafts do not count. If another
  // presentation with this roll is already submitted, block with the
  // existing submission's id so the UI can offer editing it instead.
  // Resubmitting THIS same presentation after an edit is always allowed.
  const rollKey = normalizeRoll(p.roll);
  if (rollKey) {
    const others = await listPresentations();
    const clash = others.find(
      (o) =>
        o.id !== p.id &&
        o.status === "submitted" &&
        normalizeRoll(o.roll) === rollKey
    );
    if (clash) {
      return NextResponse.json(
        {
          error:
            "এই রোল নম্বর দিয়ে ইতিমধ্যে একটি প্রেজেন্টেশন জমা দেওয়া হয়েছে। একই রোল নম্বরে নতুন করে জমা দেওয়া যাবে না — আগের জমাটি সম্পাদনা করে আবার জমা দিন।",
          existingId: clash.id,
          existingName: clash.studentName,
        },
        { status: 400 }
      );
    }
  }
  const isResubmit = (p.submitCount ?? 0) > 0;
  p.status = "submitted";
  p.submitCount = (p.submitCount ?? 0) + 1;
  await savePresentation(p);
  await logActivity(req, isResubmit ? "submission_resubmitted" : "submission_created", {
    name: p.studentName,
    roll: p.roll,
    presentationId: p.id,
  });
  return NextResponse.json({ presentation: p });
}

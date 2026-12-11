import { NextResponse } from "next/server";
import { getPresentation, savePresentation, storageReady } from "@/lib/store";
import { sessionAccount } from "@/lib/auth";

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
  p.status = "submitted";
  await savePresentation(p);
  return NextResponse.json({ presentation: p });
}

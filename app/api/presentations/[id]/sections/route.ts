import { NextResponse } from "next/server";
import { getPresentation, savePresentation, deletePhotoFile, storageReady } from "@/lib/store";
import { sessionAccount } from "@/lib/auth";
import { requireLock } from "@/lib/lock-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Delete one whole section (one task) with all its photos. Query: ?sectionId=<id> */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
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
  const { searchParams } = new URL(req.url);
  const sectionId = searchParams.get("sectionId") || "";
  let removed = false;
  for (const unit of p.units) {
    const idx = unit.sections.findIndex((s) => s.id === sectionId);
    if (idx >= 0) {
      const [section] = unit.sections.splice(idx, 1);
      for (const ph of section.photos) {
        await deletePhotoFile(id, ph.fileName, ph.url);
      }
      removed = true;
      break;
    }
  }
  if (!removed) return NextResponse.json({ error: "সেকশন পাওয়া যায়নি।" }, { status: 404 });
  p.status = "draft";
  await savePresentation(p);
  return NextResponse.json({ ok: true });
}

import { NextResponse } from "next/server";
import { getPresentation, savePresentation, putPhoto, storageReady, newId } from "@/lib/store";
import { sessionAccount } from "@/lib/auth";
import { photoIndex, uniquePhotoName } from "@/lib/naming";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Upload one photo into a section of a unit.
 * Form fields: file (binary), unitNo (1..16), sectionId, caption (optional).
 * The server assigns the canonical name unit-<u>-<title-slug>-<k>.jpg
 * whatever the original filename was (e.g. a.jpg in Unit 1, section
 * "পার্চিং" -> unit-1-পার্চিং-1.jpg).
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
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

  const form = await req.formData();
  const file = form.get("file");
  const unitNo = Number(form.get("unitNo") || 0);
  const sectionId = String(form.get("sectionId") || "");
  const caption = String(form.get("caption") || "");
  if (!(file instanceof File) || !unitNo || unitNo < 1 || unitNo > 16 || !sectionId) {
    return NextResponse.json({ error: "ছবি, ইউনিট বা সেকশন ঠিক নেই।" }, { status: 400 });
  }
  if (!file.type.startsWith("image/")) {
    return NextResponse.json({ error: "শুধু ছবি আপলোড করা যাবে।" }, { status: 400 });
  }

  const unit = p.units[unitNo - 1];
  const sectionIndex = unit.sections.findIndex((s) => s.id === sectionId);
  if (sectionIndex < 0) {
    return NextResponse.json({ error: "সেকশন পাওয়া যায়নি।" }, { status: 404 });
  }
  const section = unit.sections[sectionIndex];
  // Next free index in this section (max existing + 1, so deletions never collide).
  let k = 1;
  for (const ph of section.photos) {
    k = Math.max(k, photoIndex(ph.fileName) + 1);
  }
  // Another section in the same unit may share this title — its photos
  // would get the same name and overwrite these. Bump k until the name is
  // free anywhere in the unit.
  const taken = new Set<string>();
  for (const s of unit.sections) for (const ph of s.photos) taken.add(ph.fileName);
  const fileName = uniquePhotoName(unitNo, sectionIndex + 1, section.title, k, taken);
  const buffer = Buffer.from(await file.arrayBuffer());
  const url = await putPhoto(id, fileName, buffer, file.type || "image/jpeg");

  const photo = { id: newId(), fileName, originalName: file.name, caption, url };
  section.photos.push(photo);
  p.status = "draft";
  await savePresentation(p);
  return NextResponse.json(
    {
      photo,
      unitNo,
      sectionNo: sectionIndex + 1,
      sectionId,
      sectionTitle: section.title,
    },
    { status: 201 }
  );
}

/** Delete one photo from a section. Query: ?photoId=<id> */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const p = await getPresentation(id);
  if (!p) return NextResponse.json({ error: "পাওয়া যায়নি।" }, { status: 404 });
  const me = await sessionAccount();
  const meId = me ? me.id : null;
  if (!(meId && (p.accountId === null || p.accountId === meId))) {
    return NextResponse.json({ error: "এই প্রেজেন্টেশনটি আপনার নয়।" }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const photoId = searchParams.get("photoId") || "";
  let removed = false;
  for (const unit of p.units) {
    for (const section of unit.sections) {
      const idx = section.photos.findIndex((ph) => ph.id === photoId);
      if (idx >= 0) {
        const [ph] = section.photos.splice(idx, 1);
        const { deletePhotoFile } = await import("@/lib/store");
        await deletePhotoFile(id, ph.fileName, ph.url);
        removed = true;
        break;
      }
    }
    if (removed) break;
  }
  if (!removed) return NextResponse.json({ error: "ছবি পাওয়া যায়নি।" }, { status: 404 });
  p.status = "draft";
  await savePresentation(p);
  return NextResponse.json({ ok: true });
}

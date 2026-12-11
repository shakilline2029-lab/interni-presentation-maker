import { NextResponse } from "next/server";
import { getPresentation, savePresentation, putPhoto, storageReady, newId } from "@/lib/store";
import { sessionAccount } from "@/lib/auth";
import { photoIndex, uniquePhotoName } from "@/lib/naming";
import {
  cleanText,
  detectImageType,
  LIMITS,
  MAX_PHOTO_BYTES,
} from "@/lib/validate";
import { checkRateLimit, clientIp, rateLimited } from "@/lib/rate-limit";
import { requireLock } from "@/lib/lock-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Upload one photo into a section of a unit.
 * Form fields: file (binary), unitNo (1..16), sectionId, caption (optional).
 * The server assigns the canonical name unit-<u>-<title-slug>-<k>.jpg
 * whatever the original filename was (e.g. a.jpg in Unit 1, section
 * "পার্চিং" -> unit-1-পার্চিং-1.jpg).
 *
 * Hardening: the file is identified by its MAGIC BYTES, not the
 * client-supplied MIME type (trivially forged) — only real JPEG/PNG/
 * WebP/GIF images are accepted, at most 10 MB each, at most 10 photos
 * per section and 160 per presentation. The stored content type is the
 * detected one, never the client's claim.
 */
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
  if (
    !checkRateLimit(`upload:${id}:${clientIp(req)}`, 60, 60 * 60 * 1000)
  ) {
    return rateLimited();
  }

  const form = await req.formData();
  const file = form.get("file");
  const unitNo = Number(form.get("unitNo") || 0);
  const sectionId = String(form.get("sectionId") || "");
  const caption = cleanText(form.get("caption") || "", LIMITS.caption);
  if (!(file instanceof File) || !unitNo || unitNo < 1 || unitNo > 16 || !sectionId) {
    return NextResponse.json({ error: "ছবি, ইউনিট বা সেকশন ঠিক নেই।" }, { status: 400 });
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return NextResponse.json(
      { error: "ছবিটি অনেক বড় — ১০ MB-এর কম হতে হবে।" },
      { status: 413 }
    );
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const realType = detectImageType(buffer);
  if (!realType) {
    return NextResponse.json(
      { error: "এটি আসল ছবি নয় — শুধু JPG, PNG, WebP বা GIF ছবি আপলোড করা যাবে।" },
      { status: 400 }
    );
  }

  const unit = p.units[unitNo - 1];
  const sectionIndex = unit.sections.findIndex((s) => s.id === sectionId);
  if (sectionIndex < 0) {
    return NextResponse.json({ error: "সেকশন পাওয়া যায়নি।" }, { status: 404 });
  }
  const section = unit.sections[sectionIndex];
  if (section.photos.length >= LIMITS.photosPerSection) {
    return NextResponse.json(
      { error: `একটি কাজে সর্বোচ্চ ${LIMITS.photosPerSection}টি ছবি দেওয়া যাবে।` },
      { status: 400 }
    );
  }
  let totalPhotos = 0;
  for (const u of p.units)
    for (const s of u.sections) totalPhotos += s.photos.length;
  if (totalPhotos >= LIMITS.photosPerPresentation) {
    return NextResponse.json(
      { error: "এই প্রেজেন্টেশনে আর ছবি দেওয়া যাবে না।" },
      { status: 400 }
    );
  }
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
  const url = await putPhoto(id, fileName, buffer, realType);

  const originalName = cleanText(file.name, LIMITS.originalName)
    .replace(/[\\/]/g, "")
    .replace(/^\.+/, "");
  const photo = {
    id: newId(),
    fileName,
    originalName: originalName || "ছবি",
    caption,
    url,
  };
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
  const locked = await requireLock();
  if (locked) return locked;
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

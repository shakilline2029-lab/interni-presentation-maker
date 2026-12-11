import { NextResponse } from "next/server";
import {
  getPresentation,
  savePresentation,
  deletePresentation,
  renamePhotoFile,
  storageReady,
} from "@/lib/store";
import { sessionAccount } from "@/lib/auth";
import type { Presentation } from "@/lib/types";
import { normalizePresentation } from "@/lib/types";
import { photoIndex, uniquePhotoName } from "@/lib/naming";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Ownership: a presentation belongs to its account. The owner may read and
 * edit it; anyone may read it once it is submitted (admin view) or while it
 * is legacy/unclaimed (accountId null). The first account to save a legacy
 * presentation claims it.
 */
function canRead(p: Presentation, meId: string | null): boolean {
  return p.accountId === null || p.status === "submitted" || p.accountId === meId;
}

function canEdit(p: Presentation, meId: string | null): boolean {
  return meId !== null && (p.accountId === null || p.accountId === meId);
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const p = await getPresentation(id);
  if (!p) return NextResponse.json({ error: "পাওয়া যায়নি।" }, { status: 404 });
  const me = await sessionAccount();
  const meId = me ? me.id : null;
  if (!canRead(p, meId)) {
    return NextResponse.json({ error: "এই প্রেজেন্টেশনটি আপনার নয়।" }, { status: 403 });
  }
  return NextResponse.json({ presentation: p, isOwner: canEdit(p, meId) });
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!storageReady) {
    return NextResponse.json(
      { error: "সার্ভার স্টোরেজ সেট করা হয়নি। অ্যাডমিনকে জানান।" },
      { status: 503 }
    );
  }
  const { id } = await ctx.params;
  const existing = await getPresentation(id);
  if (!existing) return NextResponse.json({ error: "পাওয়া যায়নি।" }, { status: 404 });
  const me = await sessionAccount();
  const meId = me ? me.id : null;
  if (!canEdit(existing, meId)) {
    return NextResponse.json({ error: "এই প্রেজেন্টেশনটি আপনার নয়।" }, { status: 403 });
  }
  const body = (await req.json()) as Partial<Presentation>;
  const updated: Presentation = normalizePresentation({
    ...existing,
    ...body,
    id: existing.id,
    createdAt: existing.createdAt,
    // Claiming a legacy presentation: the first account to save it owns it.
    accountId: existing.accountId ?? meId,
  });

  // If a section's title changed, rename its photos so the stored file name
  // keeps matching the section title (unit-<u>-<title-slug>-<k>.jpg).
  // A failed rename keeps the old name — never lose a photo over a rename.
  // Names are also kept unique across the whole presentation: two sections
  // with the same title must not rename their photos onto each other.
  const takenNames = new Set<string>();
  for (const u of updated.units)
    for (const s of u.sections) for (const ph of s.photos) takenNames.add(ph.fileName);
  for (const unit of updated.units) {
    const oldUnit = existing.units.find((u) => u.no === unit.no);
    for (let si = 0; si < unit.sections.length; si++) {
      const section = unit.sections[si];
      const oldSection = oldUnit?.sections.find((s) => s.id === section.id);
      if (!oldSection || oldSection.title === section.title) continue;
      for (const ph of section.photos) {
        const k = photoIndex(ph.fileName) || 1;
        takenNames.delete(ph.fileName);
        const newName = uniquePhotoName(unit.no, si + 1, section.title, k, takenNames);
        if (newName === ph.fileName) {
          takenNames.add(ph.fileName);
          continue;
        }
        const newUrl = await renamePhotoFile(id, ph.fileName, newName, ph.url);
        if (newUrl) {
          takenNames.add(newName);
          ph.fileName = newName;
          ph.url = newUrl;
        } else {
          takenNames.add(ph.fileName);
        }
      }
    }
  }

  await savePresentation(updated);
  return NextResponse.json({ presentation: updated });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const existing = await getPresentation(id);
  if (!existing) return NextResponse.json({ ok: true });
  const me = await sessionAccount();
  const meId = me ? me.id : null;
  if (!canEdit(existing, meId)) {
    return NextResponse.json({ error: "এই প্রেজেন্টেশনটি আপনার নয়।" }, { status: 403 });
  }
  await deletePresentation(id);
  return NextResponse.json({ ok: true });
}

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
import { sanitizePresentation } from "@/lib/validate";
import { LIMITS } from "@/lib/validate";
import { checkRateLimit, clientIp, rateLimited } from "@/lib/rate-limit";
import { requireLock } from "@/lib/lock-server";
import { logActivity } from "@/lib/activity";
import { photoIndex, uniquePhotoName } from "@/lib/naming";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Throttle for the "submission_edited" activity event: the editor
// autosaves on every change, so at most one edit event per presentation
// every 10 minutes (per serverless instance) — otherwise the log drowns.
const editLoggedAt = new Map<string, number>();

/**
 * Ownership: a presentation belongs to its account. Only the owner may
 * read or edit it. (Before this, ANYONE could read a submitted
 * presentation in full by id, and the home board handed every logged-in
 * student every other student's complete submission. Submitted work is
 * now visible to others only as a name/roll/count summary on the board;
 * the admin reviews submissions server-side.)
 * Legacy/unclaimed presentations (accountId null) keep working when
 * opened directly; the first account to save one claims it.
 */
function canRead(p: Presentation, meId: string | null): boolean {
  return p.accountId === null || p.accountId === meId;
}

function canEdit(p: Presentation, meId: string | null): boolean {
  return meId !== null && (p.accountId === null || p.accountId === meId);
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const locked = await requireLock();
  if (locked) return locked;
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
  const locked = await requireLock();
  if (locked) return locked;
  if (!storageReady) {
    return NextResponse.json(
      { error: "সার্ভার স্টোরেজ সেট করা হয়নি। অ্যাডমিনকে জানান।" },
      { status: 503 }
    );
  }
  // Reject oversized bodies before parsing (a forged client could send
  // megabytes of sections/descriptions to bloat the store).
  const len = Number(req.headers.get("content-length") || 0);
  if (len > LIMITS.bodyBytes) {
    return NextResponse.json({ error: "তথ্য অনেক বড় হয়ে গেছে।" }, { status: 413 });
  }
  const { id } = await ctx.params;
  const existing = await getPresentation(id);
  if (!existing) return NextResponse.json({ error: "পাওয়া যায়নি।" }, { status: 404 });
  const me = await sessionAccount();
  const meId = me ? me.id : null;
  if (!canEdit(existing, meId)) {
    return NextResponse.json({ error: "এই প্রেজেন্টেশনটি আপনার নয়।" }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  if (JSON.stringify(body).length > LIMITS.bodyBytes) {
    return NextResponse.json({ error: "তথ্য অনেক বড় হয়ে গেছে।" }, { status: 413 });
  }
  // Sanitise: whitelist fields, strip markup, cap lengths and counts.
  // Server-owned fields (id, accountId, status, createdAt) are taken from
  // the stored record — a client can no longer PUT { status: "submitted" }
  // and skip the submit route's minimum rule.
  const updated: Presentation = sanitizePresentation(
    {
      ...body,
      // Claiming a legacy presentation: the first account to save it owns it.
      accountId: existing.accountId ?? meId,
    },
    existing
  );
  // Editing a submitted presentation reverts it to draft (the owner must
  // submit again) — this transition is applied by the server, never by
  // the client: PUT can never move a draft to "submitted".
  if (existing.status === "submitted") updated.status = "draft";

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
  const lastEdit = editLoggedAt.get(id) || 0;
  if (Date.now() - lastEdit > 10 * 60 * 1000) {
    editLoggedAt.set(id, Date.now());
    await logActivity(req, "submission_edited", {
      name: updated.studentName,
      roll: updated.roll,
      presentationId: id,
    });
  }
  return NextResponse.json({ presentation: updated });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const locked = await requireLock();
  if (locked) return locked;
  if (!checkRateLimit(`delete-pres:${clientIp(req)}`, 10, 60 * 60 * 1000)) {
    return rateLimited();
  }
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

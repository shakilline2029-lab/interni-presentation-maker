import { NextResponse } from "next/server";
import { readLocalFile, useBlob } from "@/lib/store";
import { requireLock } from "@/lib/lock-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Serves locally stored photos in local-dev mode only.
 * Hardening: only files under photos/ are served — never account or
 * presentation JSON (which hold session tokens and student data).
 */
export async function GET(req: Request) {
  const locked = await requireLock();
  if (locked) return locked;
  if (useBlob) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { searchParams } = new URL(req.url);
  const rel = searchParams.get("path") || "";
  if (!rel.startsWith("photos/")) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const f = await readLocalFile(rel);
  if (!f) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return new NextResponse(new Uint8Array(f.buffer), {
    headers: { "Content-Type": f.contentType, "Cache-Control": "public, max-age=86400" },
  });
}

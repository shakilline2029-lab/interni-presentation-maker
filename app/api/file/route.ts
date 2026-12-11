import { NextResponse } from "next/server";
import { readLocalFile, useBlob } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Serves locally stored photos in local-dev mode only. */
export async function GET(req: Request) {
  if (useBlob) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { searchParams } = new URL(req.url);
  const rel = searchParams.get("path") || "";
  const f = await readLocalFile(rel);
  if (!f) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return new NextResponse(new Uint8Array(f.buffer), {
    headers: { "Content-Type": f.contentType, "Cache-Control": "public, max-age=86400" },
  });
}

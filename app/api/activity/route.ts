import { NextResponse } from "next/server";
import { logActivity, type ActivityEvent } from "@/lib/activity";
import { checkRateLimit, clientIp, rateLimited } from "@/lib/rate-limit";
import { requireLock } from "@/lib/lock-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST { event }: client-side activity that only the browser can observe.
 * Only "app_open" is accepted here — every other event is logged
 * server-side from the route that performs it, so a client cannot forge
 * submissions or admin events into the log. Rate-limited against flooding.
 */
export async function POST(req: Request) {
  const locked = await requireLock();
  if (locked) return locked;
  if (!checkRateLimit(`activity:${clientIp(req)}`, 10, 60 * 60 * 1000)) {
    return rateLimited();
  }
  const body = await req.json().catch(() => ({}));
  const event = String(body.event || "") as ActivityEvent;
  if (event !== "app_open") {
    return NextResponse.json({ error: "অজানা ইভেন্ট।" }, { status: 400 });
  }
  await logActivity(req, "app_open");
  return NextResponse.json({ ok: true });
}

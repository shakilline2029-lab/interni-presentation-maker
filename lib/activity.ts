// Server-side activity log (admin panel's "who opened what, from where").
//
// Every event is its own tiny JSON blob — one file per event, so concurrent
// writes can never clobber each other (no read-modify-write). The admin
// overview lists the newest entries. Events are never allowed to break the
// action they describe: logActivity swallows its own errors.

import { put, list } from "@vercel/blob";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getAccount } from "./store";
import type { Account } from "./types";
import type { ActivityEntry, ActivityEvent, DeviceInfo } from "./activity-types";

const BLOB_TOKEN = process.env.BLOB_READ_WRITE_TOKEN || "";
const IS_VERCEL = process.env.VERCEL === "1";
const useBlob = IS_VERCEL ? !!BLOB_TOKEN : false;
const DATA_DIR = path.join(process.cwd(), ".data");
const ACT_DIR = path.join(DATA_DIR, "activity");

/** Best-effort client IP (Vercel sets x-forwarded-for). */
export function clientIpFrom(req: Request): string | undefined {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim().slice(0, 64) || undefined;
  const real = req.headers.get("x-real-ip");
  return real ? real.slice(0, 64) : undefined;
}

/** Parse a user-agent into device type, OS and browser (no dependency). */
export function parseUserAgent(ua: string): DeviceInfo {
  const u = ua || "";
  const isMobile = /Mobi|Android|iPhone|iPad/i.test(u) && !/iPad/i.test(u);
  const isTablet = /iPad|Tablet/i.test(u);
  const type: DeviceInfo["type"] = isTablet ? "tablet" : isMobile ? "mobile" : "desktop";
  let os = "অজানা";
  if (/Android/i.test(u)) {
    const m = u.match(/Android\s+([\d.]+)/);
    os = m ? `Android ${m[1]}` : "Android";
  } else if (/iPhone|iPad|iOS/i.test(u)) {
    const m = u.match(/OS\s+([\d_]+)/);
    os = m ? `iOS ${m[1].replace(/_/g, ".")}` : "iOS";
  } else if (/Windows/i.test(u)) os = "Windows";
  else if (/Mac OS X/i.test(u)) os = "macOS";
  else if (/Linux/i.test(u)) os = "Linux";
  let browser = "অজানা";
  if (/Edg\//i.test(u)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(u)) browser = "Opera";
  else if (/Chrome\//i.test(u) && !/Edg\//i.test(u)) browser = "Chrome";
  else if (/Firefox\//i.test(u)) browser = "Firefox";
  else if (/Safari\//i.test(u) && !/Chrome\//i.test(u)) browser = "Safari";
  else if (/WhatsApp/i.test(u)) browser = "WhatsApp";
  return { type, os, browser };
}

/** Bengali label for each event (admin panel display). */
export { ACTIVITY_LABELS } from "./activity-types";
export type { ActivityEntry, ActivityEvent, DeviceInfo } from "./activity-types";

async function writeEntry(entry: ActivityEntry): Promise<void> {
  const key = `activity/${entry.ts.replace(/[:.]/g, "-")}-${entry.id.slice(0, 8)}.json`;
  const body = JSON.stringify(entry);
  if (useBlob) {
    await put(key, body, {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 0,
      token: BLOB_TOKEN,
    });
    return;
  }
  await fs.mkdir(ACT_DIR, { recursive: true });
  await fs.writeFile(path.join(ACT_DIR, path.basename(key)), body, "utf-8");
}

/**
 * Record one event. Never throws. `req` supplies IP + user-agent; the
 * session account (if any) supplies name/roll automatically.
 */
export async function logActivity(
  req: Request,
  event: ActivityEvent,
  opts: { name?: string; roll?: string; accountId?: string; presentationId?: string } = {}
): Promise<void> {
  try {
    let { name, roll, accountId } = opts;
    if (!name && !accountId) {
      // Resolve the logged-in account from the session cookie (best effort).
      const { cookies } = await import("next/headers");
      const value = (await cookies()).get("ipm_session")?.value;
      if (value) {
        const [id] = value.split(".");
        if (id) {
          const a: Account | null = await getAccount(id).catch(() => null);
          if (a) {
            name = a.name;
            accountId = a.id;
          }
        }
      }
    }
    const ua = req.headers.get("user-agent") || "";
    const entry: ActivityEntry = {
      id: randomUUID(),
      ts: new Date().toISOString(),
      event,
      name: name || undefined,
      roll: roll || undefined,
      accountId: accountId || undefined,
      presentationId: opts.presentationId || undefined,
      ip: clientIpFrom(req),
      device: parseUserAgent(ua),
    };
    await writeEntry(entry);
  } catch {
    // Logging must never break the action it describes.
  }
}

/** Newest activity entries first (default 200). */
export async function listActivity(limit = 200): Promise<ActivityEntry[]> {
  const items: ActivityEntry[] = [];
  if (useBlob) {
    const res = await list({ prefix: "activity/", token: BLOB_TOKEN });
    const blobs = res.blobs
      .filter((b) => b.pathname.endsWith(".json"))
      .sort(
        (a, b) =>
          new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
      )
      .slice(0, limit);
    for (const b of blobs) {
      try {
        const r = await fetch(b.url, { cache: "no-store" });
        if (r.ok) items.push(await r.json());
      } catch {
        // skip unreadable entry
      }
    }
    return items;
  }
  try {
    await fs.mkdir(ACT_DIR, { recursive: true });
    const files = (await fs.readdir(ACT_DIR)).filter((f) => f.endsWith(".json"));
    files.sort().reverse();
    for (const f of files.slice(0, limit)) {
      try {
        items.push(JSON.parse(await fs.readFile(path.join(ACT_DIR, f), "utf-8")));
      } catch {
        // skip unreadable entry
      }
    }
  } catch {
    // no activity yet
  }
  items.sort((a, b) => (a.ts < b.ts ? 1 : -1));
  return items;
}

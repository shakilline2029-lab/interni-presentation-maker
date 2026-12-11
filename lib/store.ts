// Server-side storage for presentations and photos.
//
// Production (Vercel): Vercel Blob, via BLOB_READ_WRITE_TOKEN.
// Local development (no VERCEL env): plain files under .data/.
// On Vercel without a Blob token the API refuses writes with a clear
// Bengali error instead of silently losing data on the ephemeral disk.
//
// FRESHNESS RULE (live bug, 2026-12-11): the presentation/account JSON
// used to be OVERWRITTEN on every save. Vercel Blob caches a blob at the
// edge, and an overwrite does NOT reliably purge that cache — live tests
// showed the old content still served seconds after a save (a
// cache-busting "?v=" query did not help either). A login right after a
// token rotation, or a submit right after a save, could then read stale
// data and fail. So every JSON save now writes a NEW, never-before-seen
// pathname — a fresh URL can never be a stale cached copy. Old versions
// are deleted right after the new one lands. Photo blobs keep the default
// cache: their names are unique and immutable, so a photo URL never
// changes content.
// Legacy flat keys (accounts/<id>.json, presentations/<id>.json) written
// before this change are still READ as a fallback, and deleted once a
// versioned copy exists.

import { put, list, del, copy } from "@vercel/blob";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Account, Presentation } from "./types";
import { normalizeAccountName, normalizePresentation } from "./types";

const BLOB_TOKEN = process.env.BLOB_READ_WRITE_TOKEN || "";
const IS_VERCEL = process.env.VERCEL === "1";
export const useBlob = IS_VERCEL ? !!BLOB_TOKEN : false;
export const storageReady = IS_VERCEL ? !!BLOB_TOKEN : true;

const DATA_DIR = path.join(process.cwd(), ".data");

/** Fetch a Blob JSON URL. The URL is unique per write, so no cache can
 *  hold a stale copy of it; no-store is belt-and-braces. */
async function fetchJson(url: string): Promise<Response> {
  return fetch(url, { cache: "no-store" });
}

/** Unique version stamp for a JSON write: base36 time + random suffix. */
function versionStamp(): string {
  return `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;
}

type BlobItem = { pathname: string; url: string; uploadedAt: Date };

/** Newest JSON blob under a prefix (newest uploadedAt wins, pathname breaks ties). */
function latestJson(blobs: BlobItem[]): BlobItem | null {
  const jsons = blobs.filter((b) => b.pathname.endsWith(".json"));
  if (jsons.length === 0) return null;
  jsons.sort((a, b) => {
    const t = new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime();
    return t !== 0 ? t : b.pathname.localeCompare(a.pathname);
  });
  return jsons[0];
}

const PRES_DIR = path.join(DATA_DIR, "presentations");
const PHOTO_DIR = path.join(DATA_DIR, "photos");
const ACCT_DIR = path.join(DATA_DIR, "accounts");

async function ensureLocalDirs() {
  await fs.mkdir(PRES_DIR, { recursive: true });
  await fs.mkdir(PHOTO_DIR, { recursive: true });
  await fs.mkdir(ACCT_DIR, { recursive: true });
}

// ---------------------------------------------------------------- accounts

function accountKey(id: string) {
  return `accounts/${id}/${versionStamp()}.json`;
}

function legacyAccountKey(id: string) {
  return `accounts/${id}.json`;
}

/** Delete every blob under a prefix except the one to keep (Blob only). */
async function deleteBlobsExcept(prefix: string, keepUrl: string | null, onlyJson = false) {
  const res = await list({ prefix, token: BLOB_TOKEN });
  for (const b of res.blobs) {
    if (onlyJson && !b.pathname.endsWith(".json")) continue;
    if (keepUrl && b.url === keepUrl) continue;
    try {
      await del(b.url, { token: BLOB_TOKEN });
    } catch {
      // already gone
    }
  }
}

export async function listAccounts(): Promise<Account[]> {
  if (useBlob) {
    const res = await list({ prefix: "accounts/", token: BLOB_TOKEN });
    // Group by account id; keep only the newest JSON version per account.
    const byId = new Map<string, BlobItem>();
    for (const b of res.blobs) {
      if (!b.pathname.endsWith(".json")) continue;
      const parts = b.pathname.split("/");
      const id = parts.length === 3 ? parts[1] : parts[1]?.replace(/\.json$/, "");
      if (!id) continue;
      const cur = byId.get(id);
      if (
        !cur ||
        new Date(b.uploadedAt).getTime() > new Date(cur.uploadedAt).getTime()
      ) {
        byId.set(id, b);
      }
    }
    const items: Account[] = [];
    for (const b of byId.values()) {
      try {
        const r = await fetchJson(b.url);
        if (r.ok) items.push(await r.json());
      } catch {
        // skip unreadable entry
      }
    }
    return items;
  }
  await ensureLocalDirs();
  const files = await fs.readdir(ACCT_DIR).catch(() => [] as string[]);
  const items: Account[] = [];
  for (const f of files) {
    if (!f.endsWith(".json")) continue;
    try {
      items.push(JSON.parse(await fs.readFile(path.join(ACCT_DIR, f), "utf-8")));
    } catch {
      // skip unreadable entry
    }
  }
  return items;
}

export async function getAccount(id: string): Promise<Account | null> {
  if (useBlob) {
    // Newest versioned copy first; fall back to the pre-versioning flat key.
    const res = await list({ prefix: `accounts/${id}/`, token: BLOB_TOKEN });
    let blob = latestJson(res.blobs as BlobItem[]);
    if (!blob) {
      const legacy = await list({ prefix: legacyAccountKey(id), token: BLOB_TOKEN });
      blob =
        (legacy.blobs as BlobItem[]).find((b) => b.pathname === legacyAccountKey(id)) ||
        null;
    }
    if (!blob) return null;
    const r = await fetchJson(blob.url);
    if (!r.ok) return null;
    return (await r.json()) as Account;
  }
  try {
    return JSON.parse(await fs.readFile(path.join(ACCT_DIR, `${id}.json`), "utf-8"));
  } catch {
    return null;
  }
}

/** Find an account by name (normalized; Latin names compared case-insensitively). */
export async function getAccountByName(name: string): Promise<Account | null> {
  const key = normalizeAccountName(name).toLowerCase();
  const accounts = await listAccounts();
  return (
    accounts.find((a) => normalizeAccountName(a.name).toLowerCase() === key) || null
  );
}

export async function saveAccount(a: Account): Promise<void> {
  if (useBlob) {
    const key = accountKey(a.id);
    const saved = await put(key, JSON.stringify(a), {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
      // A fresh pathname is never cached stale; max-age 0 as well.
      cacheControlMaxAge: 0,
      token: BLOB_TOKEN,
    });
    // Remove older versions (and the legacy flat key) now the new copy is live.
    await deleteBlobsExcept(`accounts/${a.id}/`, saved.url, true);
    const legacy = await list({ prefix: legacyAccountKey(a.id), token: BLOB_TOKEN });
    for (const b of legacy.blobs) {
      if (b.pathname === legacyAccountKey(a.id)) {
        try {
          await del(b.url, { token: BLOB_TOKEN });
        } catch {
          // already gone
        }
      }
    }
    return;
  }
  await ensureLocalDirs();
  await fs.writeFile(path.join(ACCT_DIR, `${a.id}.json`), JSON.stringify(a, null, 2), "utf-8");
}

/** Delete an account and every presentation (with photos) that belongs to it. */
export async function deleteAccount(id: string): Promise<void> {
  const mine = (await listPresentations()).filter((p) => p.accountId === id);
  for (const p of mine) await deletePresentation(p.id);
  if (useBlob) {
    await deleteBlobsExcept(`accounts/${id}/`, null);
    const legacy = await list({ prefix: legacyAccountKey(id), token: BLOB_TOKEN });
    for (const b of legacy.blobs) {
      if (b.pathname === legacyAccountKey(id)) {
        try {
          await del(b.url, { token: BLOB_TOKEN });
        } catch {
          // already gone
        }
      }
    }
    return;
  }
  await fs.rm(path.join(ACCT_DIR, `${id}.json`), { force: true });
}

export function newId(): string {
  return randomUUID();
}

// ------------------------------------------------------- admin PIN lock ---

export interface AdminPinLock {
  failures: number;
  lockedUntil: number; // epoch ms; 0 = not locked
}

function adminPinLockKey() {
  return `admin/pin-lock/${versionStamp()}.json`;
}

function legacyAdminPinLockKey() {
  return `admin/pin-lock.json`;
}

/** Brute-force counter for the admin PIN (Blob-backed, survives instances). */
export async function getAdminPinLock(): Promise<AdminPinLock> {
  const empty: AdminPinLock = { failures: 0, lockedUntil: 0 };
  if (useBlob) {
    const res = await list({ prefix: "admin/pin-lock/", token: BLOB_TOKEN });
    let blob = latestJson(res.blobs as BlobItem[]);
    if (!blob) {
      const legacy = await list({ prefix: legacyAdminPinLockKey(), token: BLOB_TOKEN });
      blob =
        (legacy.blobs as BlobItem[]).find(
          (b) => b.pathname === legacyAdminPinLockKey()
        ) || null;
    }
    if (!blob) return empty;
    try {
      const r = await fetchJson(blob.url);
      if (!r.ok) return empty;
      const data = (await r.json()) as Partial<AdminPinLock>;
      return {
        failures: typeof data.failures === "number" ? data.failures : 0,
        lockedUntil: typeof data.lockedUntil === "number" ? data.lockedUntil : 0,
      };
    } catch {
      return empty;
    }
  }
  try {
    const raw = await fs.readFile(
      path.join(DATA_DIR, "admin-pin-lock.json"),
      "utf-8"
    );
    const data = JSON.parse(raw) as Partial<AdminPinLock>;
    return {
      failures: typeof data.failures === "number" ? data.failures : 0,
      lockedUntil: typeof data.lockedUntil === "number" ? data.lockedUntil : 0,
    };
  } catch {
    return empty;
  }
}

export async function saveAdminPinLock(state: AdminPinLock): Promise<void> {
  if (useBlob) {
    const saved = await put(adminPinLockKey(), JSON.stringify(state), {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 0,
      token: BLOB_TOKEN,
    });
    await deleteBlobsExcept("admin/pin-lock/", saved.url, true);
    const legacy = await list({ prefix: legacyAdminPinLockKey(), token: BLOB_TOKEN });
    for (const b of legacy.blobs) {
      if (b.pathname === legacyAdminPinLockKey()) {
        try {
          await del(b.url, { token: BLOB_TOKEN });
        } catch {
          // already gone
        }
      }
    }
    return;
  }
  await ensureLocalDirs();
  await fs.writeFile(
    path.join(DATA_DIR, "admin-pin-lock.json"),
    JSON.stringify(state),
    "utf-8"
  );
}

function blobKey(id: string) {
  return `presentations/${id}/${versionStamp()}.json`;
}

function legacyBlobKey(id: string) {
  return `presentations/${id}.json`;
}

export async function listPresentations(): Promise<Presentation[]> {
  if (useBlob) {
    const res = await list({ prefix: "presentations/", token: BLOB_TOKEN });
    // Group by presentation id; keep only the newest JSON version per id.
    // Photo files live under the same prefix but never end in .json.
    const byId = new Map<string, BlobItem>();
    for (const b of res.blobs) {
      if (!b.pathname.endsWith(".json")) continue;
      const parts = b.pathname.split("/");
      const id =
        parts.length === 3 ? parts[1] : parts[1]?.replace(/\.json$/, "");
      if (!id) continue;
      const cur = byId.get(id);
      if (
        !cur ||
        new Date(b.uploadedAt).getTime() > new Date(cur.uploadedAt).getTime()
      ) {
        byId.set(id, b);
      }
    }
    const items: Presentation[] = [];
    for (const b of byId.values()) {
      try {
        const r = await fetchJson(b.url);
        if (r.ok) items.push(normalizePresentation(await r.json()));
      } catch {
        // skip unreadable entry
      }
    }
    items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    return items;
  }
  await ensureLocalDirs();
  const files = await fs.readdir(PRES_DIR).catch(() => [] as string[]);
  const items: Presentation[] = [];
  for (const f of files) {
    if (!f.endsWith(".json")) continue;
    try {
      const raw = await fs.readFile(path.join(PRES_DIR, f), "utf-8");
      items.push(normalizePresentation(JSON.parse(raw)));
    } catch {
      // skip unreadable entry
    }
  }
  items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return items;
}

export async function getPresentation(id: string): Promise<Presentation | null> {
  if (useBlob) {
    // Newest versioned copy first; fall back to the pre-versioning flat key.
    const res = await list({ prefix: `presentations/${id}/`, token: BLOB_TOKEN });
    let blob = latestJson(res.blobs as BlobItem[]);
    if (!blob) {
      const legacy = await list({ prefix: legacyBlobKey(id), token: BLOB_TOKEN });
      blob =
        (legacy.blobs as BlobItem[]).find((b) => b.pathname === legacyBlobKey(id)) ||
        null;
    }
    if (!blob) return null;
    const r = await fetchJson(blob.url);
    if (!r.ok) return null;
    return normalizePresentation(await r.json());
  }
  try {
    const raw = await fs.readFile(path.join(PRES_DIR, `${id}.json`), "utf-8");
    return normalizePresentation(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function savePresentation(p: Presentation): Promise<void> {
  p.updatedAt = new Date().toISOString();
  if (useBlob) {
    const key = blobKey(p.id);
    const saved = await put(key, JSON.stringify(p), {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
      // A fresh pathname is never cached stale; max-age 0 as well.
      cacheControlMaxAge: 0,
      token: BLOB_TOKEN,
    });
    // Remove older JSON versions (never photos — only .json) and the
    // legacy flat key, now the new copy is live.
    await deleteBlobsExcept(`presentations/${p.id}/`, saved.url, true);
    const legacy = await list({ prefix: legacyBlobKey(p.id), token: BLOB_TOKEN });
    for (const b of legacy.blobs) {
      if (b.pathname === legacyBlobKey(p.id)) {
        try {
          await del(b.url, { token: BLOB_TOKEN });
        } catch {
          // already gone
        }
      }
    }
    return;
  }
  await ensureLocalDirs();
  await fs.writeFile(path.join(PRES_DIR, `${p.id}.json`), JSON.stringify(p, null, 2), "utf-8");
}

export async function deletePresentation(id: string): Promise<void> {
  if (useBlob) {
    // JSON versions + legacy key + photos all live under this id.
    await deleteBlobsExcept(`presentations/${id}/`, null);
    const legacy = await list({ prefix: legacyBlobKey(id), token: BLOB_TOKEN });
    for (const b of legacy.blobs) {
      if (b.pathname === legacyBlobKey(id)) {
        try {
          await del(b.url, { token: BLOB_TOKEN });
        } catch {
          // already gone
        }
      }
    }
    return;
  }
  await fs.rm(path.join(PRES_DIR, `${id}.json`), { force: true });
  await fs.rm(path.join(PHOTO_DIR, id), { recursive: true, force: true });
}

/** Store one uploaded photo and return its public URL. */
export async function putPhoto(
  presId: string,
  fileName: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  const key = `presentations/${presId}/${fileName}`;
  if (useBlob) {
    const b = await put(key, buffer, {
      access: "public",
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
      token: BLOB_TOKEN,
    });
    return b.url;
  }
  await ensureLocalDirs();
  const dir = path.join(PHOTO_DIR, presId);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, fileName), buffer);
  return `/api/file?path=${encodeURIComponent(`photos/${presId}/${fileName}`)}`;
}

export async function deletePhotoFile(presId: string, fileName: string, url: string): Promise<void> {
  if (useBlob) {
    try {
      await del(url, { token: BLOB_TOKEN });
    } catch {
      // already gone
    }
    return;
  }
  await fs.rm(path.join(PHOTO_DIR, presId, fileName), { force: true });
}

/**
 * Rename a stored photo file (used when a section title changes, so the
 * file name keeps matching the section title). Returns the new public URL,
 * or null if the rename failed (the caller then keeps the old name).
 */
export async function renamePhotoFile(
  presId: string,
  oldFileName: string,
  newFileName: string,
  oldUrl: string
): Promise<string | null> {
  if (oldFileName === newFileName) return oldUrl;
  if (useBlob) {
    try {
      const key = `presentations/${presId}/${newFileName}`;
      const copied = await copy(oldUrl, key, { access: "public", allowOverwrite: true, token: BLOB_TOKEN });
      await del(oldUrl, { token: BLOB_TOKEN });
      return copied.url;
    } catch {
      return null;
    }
  }
  try {
    await fs.rename(
      path.join(PHOTO_DIR, presId, oldFileName),
      path.join(PHOTO_DIR, presId, newFileName)
    );
    return `/api/file?path=${encodeURIComponent(`photos/${presId}/${newFileName}`)}`;
  } catch {
    return null;
  }
}

export async function readLocalFile(relPath: string): Promise<{ buffer: Buffer; contentType: string } | null> {
  const safe = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, "");
  const full = path.join(DATA_DIR, safe);
  if (!full.startsWith(DATA_DIR)) return null;
  try {
    const buffer = await fs.readFile(full);
    const ext = path.extname(full).toLowerCase();
    const contentType =
      ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    return { buffer, contentType };
  } catch {
    return null;
  }
}

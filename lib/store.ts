// Server-side storage for presentations and photos.
//
// Production (Vercel): Vercel Blob, via BLOB_READ_WRITE_TOKEN.
// Local development (no VERCEL env): plain files under .data/.
// On Vercel without a Blob token the API refuses writes with a clear
// Bengali error instead of silently losing data on the ephemeral disk.
//
// FRESHNESS RULE (live bug, 2026-12-11): the presentation/account JSON is
// overwritten on every save. Vercel Blob caches a blob at the edge for up
// to a year by default, so a plain read can return a STALE copy — the next
// save then merges and renames photos against old data, a submit can see
// an old roll number, and a login can fail because the rotated session
// token is not visible yet. So the JSON blobs are written with
// cacheControlMaxAge: 0, always read with fetch cache "no-store", AND read
// through a cache-busting query (a fresh URL each time) — the last one is
// what actually defeats an edge cache that already holds an old copy
// written before this fix. Photo blobs keep the default cache: their names
// are unique and immutable, so a photo URL never changes content.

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

/** Fetch a Blob JSON URL so no cache — edge or local — can serve a stale copy. */
async function freshJson(url: string): Promise<Response> {
  const sep = url.includes("?") ? "&" : "?";
  return fetch(`${url}${sep}v=${Date.now()}`, { cache: "no-store" });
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
  return `accounts/${id}.json`;
}

export async function listAccounts(): Promise<Account[]> {
  if (useBlob) {
    const res = await list({ prefix: "accounts/", token: BLOB_TOKEN });
    const items: Account[] = [];
    for (const b of res.blobs) {
      if (!b.pathname.endsWith(".json")) continue;
      try {
        const r = await freshJson(b.url);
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
    const res = await list({ prefix: accountKey(id), token: BLOB_TOKEN });
    const blob = res.blobs.find((b) => b.pathname === accountKey(id));
    if (!blob) return null;
    const r = await freshJson(blob.url);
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
    await put(accountKey(a.id), JSON.stringify(a), {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
      // The JSON is overwritten on every save: a cached copy would be
      // served stale, and the next save would then merge/rename against
      // old data (live bug found 2026-12-11). Never cache it.
      cacheControlMaxAge: 0,
      token: BLOB_TOKEN,
    });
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
    const res = await list({ prefix: accountKey(id), token: BLOB_TOKEN });
    for (const b of res.blobs) await del(b.url, { token: BLOB_TOKEN });
    return;
  }
  await fs.rm(path.join(ACCT_DIR, `${id}.json`), { force: true });
}

export function newId(): string {
  return randomUUID();
}

function blobKey(id: string) {
  return `presentations/${id}.json`;
}

export async function listPresentations(): Promise<Presentation[]> {
  if (useBlob) {
    const res = await list({ prefix: "presentations/", token: BLOB_TOKEN });
    const items: Presentation[] = [];
    for (const b of res.blobs) {
      if (!b.pathname.endsWith(".json")) continue;
      try {
        const r = await freshJson(b.url);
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
    const res = await list({ prefix: blobKey(id), token: BLOB_TOKEN });
    const blob = res.blobs.find((b) => b.pathname === blobKey(id));
    if (!blob) return null;
    const r = await freshJson(blob.url);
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
    await put(blobKey(p.id), JSON.stringify(p), {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
      // The JSON is overwritten on every save: a cached copy would be
      // served stale, and the next save would then merge/rename against
      // old data (live bug found 2026-12-11). Never cache it.
      cacheControlMaxAge: 0,
      token: BLOB_TOKEN,
    });
    return;
  }
  await ensureLocalDirs();
  await fs.writeFile(path.join(PRES_DIR, `${p.id}.json`), JSON.stringify(p, null, 2), "utf-8");
}

export async function deletePresentation(id: string): Promise<void> {
  if (useBlob) {
    const res = await list({ prefix: `presentations/${id}`, token: BLOB_TOKEN });
    for (const b of res.blobs) {
      await del(b.url, { token: BLOB_TOKEN });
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

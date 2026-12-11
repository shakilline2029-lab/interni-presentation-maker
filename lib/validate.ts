// Server-side input validation + sanitisation for every write endpoint.
//
// The editor runs in the browser, so anything it sends can be forged:
// a client can PUT any JSON, upload any file, or call submit directly.
// Nothing the client sends is trusted here — every field is re-checked,
// stripped of markup, length-capped and shape-checked on the server
// before it is stored. The editor's own validation is only a convenience.

import type { Presentation, Section } from "./types";
import { normalizePresentation, normalizeRoll } from "./types";

// ------------------------------------------------------------------ text ---

/** Strip HTML tags, control characters and excess whitespace; cap length. */
export function cleanText(value: unknown, maxLen: number): string {
  let s = typeof value === "string" ? value : value == null ? "" : String(value);
  s = s.replace(/<[^>]*>/g, ""); // strip any <tag>
  // eslint-disable-next-line no-control-regex
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  s = s.replace(/\s+/g, " ").trim();
  return s.slice(0, maxLen);
}

/** Field length caps (characters). Generous for real input, bounded so a
 *  forged request cannot bloat the store or the later PPTX build. */
export const LIMITS = {
  name: 80,
  roll: 30,
  regNo: 30,
  session: 20,
  institute: 80,
  place: 80,
  office: 120,
  year: 10,
  areaField: 120,
  sectionTitle: 120,
  sectionDate: 10,
  sectionDescription: 2000,
  caption: 120,
  originalName: 100,
  sectionsPerUnit: 20,
  photosPerSection: 10,
  photosPerPresentation: 160,
  bodyBytes: 1_000_000, // PUT JSON body cap
} as const;

// -------------------------------------------------------------- photo url ---

/**
 * A stored photo URL must point at our own storage: either the local
 * /api/file route for photos, or a Vercel Blob public URL. Anything else
 * (an external image, a data: URI, a script URL) is forged and dropped.
 */
export function isSafePhotoUrl(url: unknown): boolean {
  if (typeof url !== "string" || !url) return false;
  // Local photo URLs are percent-encoded (/api/file?path=photos%2F...),
  // so check the decoded form.
  let u = url;
  try {
    u = decodeURIComponent(url);
  } catch {
    // keep the raw value
  }
  if (u.startsWith("/api/file?path=photos/") && !u.includes("..")) return true;
  if (
    u.startsWith("https://") &&
    u.includes(".public.blob.vercel-storage.com/") &&
    !u.includes("..")
  ) {
    return true;
  }
  return false;
}

const FILE_NAME_RE = /^unit-\d+-.+-\d+\.(jpg|jpeg|png|webp|gif)$/i;

/** A stored photo record is kept only if its name and URL look server-made. */
function cleanPhoto(ph: unknown): Section["photos"][number] | null {
  if (!ph || typeof ph !== "object") return null;
  const p = ph as Record<string, unknown>;
  const fileName = typeof p.fileName === "string" ? p.fileName : "";
  if (!FILE_NAME_RE.test(fileName)) return null;
  if (!isSafePhotoUrl(p.url)) return null;
  const originalName = cleanText(p.originalName, LIMITS.originalName)
    .replace(/[\\/]/g, "")
    .replace(/^\.+/, "");
  return {
    id: typeof p.id === "string" ? p.id.slice(0, 64) : "",
    fileName,
    originalName: originalName || "ছবি",
    caption: cleanText(p.caption, LIMITS.caption),
    url: p.url as string,
  };
}

// ----------------------------------------------------------- presentation ---

/**
 * Rebuild a presentation from untrusted client JSON, keeping only known
 * fields within their caps. Server-owned fields (id, accountId, status,
 * createdAt) are ALWAYS taken from the stored record — a client must never
 * be able to set its own owner, or mark itself submitted to skip the
 * submit route's minimum rule.
 */
export function sanitizePresentation(
  raw: unknown,
  existing: Presentation
): Presentation {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const area = (b.area && typeof b.area === "object" ? b.area : {}) as Record<
    string,
    unknown
  >;
  const theme = b.theme;
  const coverDesign = b.coverDesign;
  const cleaned: Presentation = normalizePresentation({
    ...existing,
    studentName: cleanText(b.studentName, LIMITS.name),
    roll: normalizeRoll(cleanText(b.roll, LIMITS.roll)),
    regNo: cleanText(b.regNo, LIMITS.regNo),
    session: cleanText(b.session, LIMITS.session),
    institute: cleanText(b.institute, LIMITS.institute),
    institutePlace: cleanText(b.institutePlace, LIMITS.place),
    office: cleanText(b.office, LIMITS.office),
    year: cleanText(b.year, LIMITS.year),
    area: {
      unionCount: cleanText(area.unionCount, LIMITS.areaField),
      upazilaArea: cleanText(area.upazilaArea, LIMITS.areaField),
      unionName: cleanText(area.unionName, LIMITS.areaField),
      blockName: cleanText(area.blockName, LIMITS.areaField),
      blockArea: cleanText(area.blockArea, LIMITS.areaField),
      villages: cleanText(area.villages, LIMITS.areaField),
    },
    theme:
      theme === "teal" ||
      theme === "forest" ||
      theme === "emerald" ||
      theme === "blue" ||
      theme === "maroon" ||
      theme === "plum"
        ? theme
        : existing.theme,
    coverDesign:
      coverDesign === "classic" || coverDesign === "band" || coverDesign === "minimal"
        ? coverDesign
        : existing.coverDesign,
    units: Array.isArray(b.units) ? b.units : existing.units,
    // Server-owned — never from the client:
    id: existing.id,
    accountId: existing.accountId,
    status: existing.status,
    submitCount: existing.submitCount ?? 0,
    createdAt: existing.createdAt,
  });
  // Normalise + cap sections and photos per unit/section.
  let totalPhotos = 0;
  for (const unit of cleaned.units) {
    unit.sections = unit.sections.slice(0, LIMITS.sectionsPerUnit).map((s) => {
      const title = cleanText(s.title, LIMITS.sectionTitle);
      const date =
        typeof s.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.date)
          ? s.date
          : "";
      const photos: Section["photos"] = [];
      for (const ph of (Array.isArray(s.photos) ? s.photos : []).slice(
        0,
        LIMITS.photosPerSection
      )) {
        if (totalPhotos >= LIMITS.photosPerPresentation) break;
        const kept = cleanPhoto(ph);
        if (kept) {
          photos.push(kept);
          totalPhotos++;
        }
      }
      return {
        id: typeof s.id === "string" ? s.id.slice(0, 64) : "",
        title,
        date,
        description: cleanText(s.description, LIMITS.sectionDescription),
        photos,
      };
    });
  }
  return cleaned;
}

// ----------------------------------------------------------------- images ---

/** Largest single photo accepted: 10 MB (phone photos are a few MB). */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

const MAGIC: Array<{ type: string; bytes: number[]; mask?: number[] }> = [
  { type: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { type: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38] }, // GIF8
  { type: "image/webp", bytes: [0x52, 0x49, 0x46, 0x46] }, // RIFF....
];

/**
 * Identify a file by its magic bytes, not by the client-supplied MIME type
 * (which is trivially forged). WebP needs the extra "WEBP" marker at
 * offset 8. Returns the real MIME type, or null when it is not an image.
 */
export function detectImageType(buffer: Buffer): string | null {
  for (const m of MAGIC) {
    if (m.bytes.every((b, i) => buffer[i] === b)) {
      if (m.type === "image/webp") {
        if (
          buffer[8] === 0x57 &&
          buffer[9] === 0x45 &&
          buffer[10] === 0x42 &&
          buffer[11] === 0x50
        ) {
          return m.type;
        }
        continue;
      }
      return m.type;
    }
  }
  return null;
}

/** A safe file name for the demo PPTX download (no path separators). */
export function safeDownloadName(name: string): string {
  const base = cleanText(name, 60).replace(/[\/\\?%*:|"<>]/g, "").replace(/^\.+/, "");
  return base || "presentation";
}

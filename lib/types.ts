// Shared data model for ইন্টারনি প্রেজেন্টেশন মেকার
//
// IMPORTANT — the unit/section model:
// A unit (1–16) does NOT have a name and does NOT hold one task. It holds
// SEVERAL different tasks, done step by step on different days. Each task is
// its own SECTION with its own title, optional date, optional description
// and its own photos. A unit with no sections means the student did no work
// there, and it produces no slides. In the presentation EACH SECTION becomes
// its own slide, in unit order.

import { photoFileName } from "./naming";
export { photoFileName };

/** A user account: just the name. No password, no number of any kind. */
export interface Account {
  id: string;
  name: string;
  /** Random session token; the login cookie is "<id>.<token>". */
  token: string;
  createdAt: string;
}

/** Normalize an account name for lookup: trim + collapse inner spaces. */
export function normalizeAccountName(input: string): string {
  return (input || "").trim().replace(/\s+/g, " ");
}

export interface Photo {
  id: string;
  /** Auto-assigned canonical name, e.g. unit-1-পার্চিং-1.jpg */
  fileName: string;
  /** The name the file had on the student's device, e.g. a.jpg */
  originalName: string;
  caption: string;
  /** Public URL (Vercel Blob) or local /api/file URL */
  url: string;
}

export interface Section {
  id: string;
  /** Title of the task, e.g. "পার্চিং" (required in the UI) */
  title: string;
  /** Optional date the task was done (YYYY-MM-DD from a date input) */
  date: string;
  /** Optional short description of the task */
  description: string;
  photos: Photo[];
}

export interface Unit {
  no: number;
  sections: Section[];
}

export interface AreaInfo {
  unionCount: string;
  upazilaArea: string;
  unionName: string;
  blockName: string;
  blockArea: string;
  villages: string;
}

export type ThemeId = "teal" | "forest" | "emerald" | "blue" | "maroon" | "plum";
export type CoverDesignId = "classic" | "band" | "minimal";

export type PresentationStatus = "draft" | "submitted";

export interface Presentation {
  id: string;
  /** Owner account id; null = legacy/unclaimed data (kept working as before). */
  accountId: string | null;
  studentName: string;
  roll: string;
  regNo: string;
  session: string;
  institute: string;
  institutePlace: string;
  office: string;
  year: string;
  area: AreaInfo;
  theme: ThemeId;
  coverDesign: CoverDesignId;
  units: Unit[];
  status: PresentationStatus;
  /** How many times this presentation has been submitted (server-kept). */
  submitCount?: number;
  createdAt: string;
  updatedAt: string;
}

/** Canonical roll number for comparison: trim, Bengali digits -> Latin, no spaces. */
export function normalizeRoll(roll: string): string {
  return (roll || "")
    .trim()
    .replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d).toString())
    .replace(/\s+/g, "");
}

export function blankSection(id: string): Section {
  return { id, title: "", date: "", description: "", photos: [] };
}

export function blankUnit(no: number): Unit {
  return { no, sections: [] };
}

export function blankPresentation(): Presentation {
  const now = new Date().toISOString();
  return {
    id: "",
    accountId: null,
    studentName: "",
    roll: "",
    regNo: "",
    session: "",
    institute: "কৃষি প্রশিক্ষণ ইনস্টিটিউট",
    institutePlace: "দৌলতপুর, খুলনা",
    office: "উপজেলা কৃষি অফিস, ডুমুরিয়া, খুলনা।",
    year: "২০২৬",
    area: {
      unionCount: "",
      upazilaArea: "",
      unionName: "",
      blockName: "",
      blockArea: "",
      villages: "",
    },
    theme: "teal",
    coverDesign: "classic",
    units: Array.from({ length: 16 }, (_, i) => blankUnit(i + 1)),
    status: "draft",
    createdAt: now,
    updatedAt: now,
  };
}

/** A section counts as filled when it has a title, a description or photos. */
export function sectionFilled(s: Section): boolean {
  return s.title.trim() !== "" || s.description.trim() !== "" || s.photos.length > 0;
}

/** One slide per filled section, in unit order. */
export interface SectionSlide {
  unitNo: number;
  sectionNo: number;
  section: Section;
}

export function sectionSlides(p: Presentation): SectionSlide[] {
  const out: SectionSlide[] = [];
  for (const unit of p.units) {
    unit.sections.forEach((section, i) => {
      if (sectionFilled(section)) {
        out.push({ unitNo: unit.no, sectionNo: i + 1, section });
      }
    });
  }
  return out;
}

/** Units that have at least one filled section. */
export function filledUnitCount(p: Presentation): number {
  return p.units.filter((u) => u.sections.some(sectionFilled)).length;
}

/**
 * Minimum acceptance rule for a submission: at least this many units must
 * have some work. Up to 6 of the 16 units may be empty, but a submission
 * with fewer than 10 units done is not acceptable — the student must go
 * back and complete more first. Enforced both in the editor's confirmation
 * dialog and server-side in the submit route.
 */
export const MIN_FILLED_UNITS = 10;

/** Total number of filled sections (tasks) in the presentation. */
export function sectionCount(p: Presentation): number {
  return sectionSlides(p).length;
}

export function photoCount(p: Presentation): number {
  return p.units.reduce(
    (n, u) => n + u.sections.reduce((m, s) => m + s.photos.length, 0),
    0
  );
}

/** Bengali digits for display, e.g. 2025-12-05 -> ২০২৫-১২-০৫. */
export function toBengaliDigits(s: string): string {
  return s.replace(/[0-9]/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
}

/**
 * Normalise a stored presentation into the current shape.
 * Old-shape units (title/description/photos on the unit itself) become one
 * section carrying the old title, description and photos.
 */
export function normalizePresentation(raw: unknown): Presentation {
  const p = raw as Presentation;
  const units: Unit[] = Array.from({ length: 16 }, (_, i) => {
    const no = i + 1;
    const old = (p.units || [])[i] as unknown as
      | (Unit & { title?: string; description?: string; photos?: Photo[] })
      | undefined;
    if (!old) return { no, sections: [] };
    if (Array.isArray(old.sections)) {
      return {
        no,
        sections: old.sections.map((s) => ({
          id: s.id || `sec-${no}-${Math.random().toString(36).slice(2, 8)}`,
          title: s.title || "",
          date: s.date || "",
          description: s.description || "",
          photos: Array.isArray(s.photos) ? s.photos : [],
        })),
      };
    }
    // Old shape: one task per unit.
    const title = (old.title || "").trim();
    const description = (old.description || "").trim();
    const photos = Array.isArray(old.photos) ? old.photos : [];
    if (!title && !description && photos.length === 0) return { no, sections: [] };
    return {
      no,
      sections: [
        {
          id: `sec-${no}-legacy`,
          title,
          date: "",
          description,
          photos,
        },
      ],
    };
  });
  return { ...p, accountId: (p as Presentation).accountId ?? null, units };
}

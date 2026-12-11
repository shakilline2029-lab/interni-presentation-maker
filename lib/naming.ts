// Canonical photo file naming.
//
// A photo belongs to one SECTION (one task) inside a unit, and its stored
// name must say so: unit-<unitNo>-<section-title-slug>-<k>.jpg
// e.g. a photo of the "পার্চিং" task in Unit 1 becomes unit-1-পার্চিং-1.jpg.
// Bengali is kept in the name; spaces become hyphens; the title part is
// truncated to ~30 characters. An untitled section falls back to
// unit-<u>-sec-<s>-<k>.jpg (s = 1-based section index inside the unit).

/** Turn a section title into a filename-safe slug, keeping Bengali. */
export function titleSlug(title: string): string {
  const cleaned = title.trim().replace(/\s+/g, "-");
  const kept = [...cleaned]
    .filter((ch) => /[\u0980-\u09FFa-zA-Z0-9-]/.test(ch))
    .join("");
  const squashed = kept.replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  return squashed.slice(0, 30).replace(/-+$/g, "");
}

/** Canonical file name for the k-th photo of a section. */
export function photoFileName(
  unitNo: number,
  sectionIndex: number,
  title: string,
  k: number
): string {
  const slug = titleSlug(title);
  const mid = slug || `sec-${sectionIndex}`;
  return `unit-${unitNo}-${mid}-${k}.jpg`;
}

/** The trailing photo index k from a canonical file name, or 0. */
export function photoIndex(fileName: string): number {
  const m = fileName.match(/-(\d+)\.jpg$/);
  return m ? Number(m[1]) : 0;
}

// Colour themes and cover designs (approved design language:
// clean white, deep green #1B5E20 + gold #C9A227)

import type { CoverDesignId, ThemeId } from "./types";

export interface Theme {
  id: ThemeId;
  name: string;
  primary: string;
  dark: string;
  light: string;
  gold: string;
}

export const THEMES: Theme[] = [
  { id: "teal", name: "সবুজ (মূল)", primary: "#1B5E20", dark: "#123D16", light: "#F2F7F2", gold: "#C9A227" },
  { id: "forest", name: "গাঢ় সবুজ", primary: "#14532D", dark: "#0C3319", light: "#EFF6EF", gold: "#C9A227" },
  { id: "emerald", name: "পান্না সবুজ", primary: "#047857", dark: "#065F46", light: "#EFF8F4", gold: "#C9A227" },
  { id: "blue", name: "নীল", primary: "#1E40AF", dark: "#172F7A", light: "#EFF3FB", gold: "#C9A227" },
  { id: "maroon", name: "মেরুন", primary: "#7F1D1D", dark: "#571111", light: "#FAF0F0", gold: "#C9A227" },
  { id: "plum", name: "বেগুনি", primary: "#581C87", dark: "#3D1160", light: "#F7F0FB", gold: "#C9A227" },
];

export function themeById(id: ThemeId): Theme {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}

export const COVER_DESIGNS: { id: CoverDesignId; name: string; hint: string }[] = [
  { id: "classic", name: "ক্লাসিক", hint: "দুই লোগো মাঝখানে, মাঝখানে শিরোনাম" },
  { id: "band", name: "ব্যান্ড", hint: "সবুজ ব্যান্ডে বড় শিরোনাম" },
  { id: "minimal", name: "মিনিমাল", hint: "সাদামাটা, বাম দিকে সাজানো" },
];

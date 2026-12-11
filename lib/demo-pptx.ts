// Client-side demo PPTX builder (PptxGenJS).
// This is only a rough idea of how the presentation will look —
// the final professional file is prepared by the admin after submission.

import PptxGenJS from "pptxgenjs";
import type { Presentation, Photo } from "./types";
import { sectionSlides, toBengaliDigits } from "./types";
import { themeById } from "./themes";
import { safeDownloadName } from "./validate";

const SERIF = "Noto Serif Bengali";
const SANS = "Noto Sans Bengali";

async function toDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace("#", "");
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

export async function buildDemoPptx(p: Presentation): Promise<void> {
  const theme = themeById(p.theme);
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "WIDE", width: 13.333, height: 7.5 });
  pptx.layout = "WIDE";
  pptx.title = `মাঠ সংযুক্তি প্রশিক্ষণ ${p.year} — ${p.studentName || "শিক্ষার্থী"} (ডেমো)`;
  pptx.author = "ইন্টারনি প্রেজেন্টেশন মেকার";

  const govt = await toDataUrl("/govt-logo.png");
  const dae = await toDataUrl("/dae-logo.png");

  const edge = (slide: PptxGenJS.Slide) => {
    slide.addShape("rect", { x: 0, y: 0, w: 13.333, h: 0.075, fill: { color: theme.primary } });
    slide.addShape("rect", { x: 0, y: 0.075, w: 13.333, h: 0.022, fill: { color: theme.gold } });
    slide.addShape("rect", { x: 0, y: 7.36, w: 13.333, h: 0.14, fill: { color: theme.primary } });
    slide.addShape("rect", { x: 0, y: 7.338, w: 13.333, h: 0.022, fill: { color: theme.gold } });
  };
  const bg = (slide: PptxGenJS.Slide) => {
    slide.background = { color: "FFFFFF" };
    edge(slide);
  };

  // ---------- Cover ----------
  {
    const s = pptx.addSlide();
    bg(s);
    if (govt) s.addImage({ data: govt, x: 5.42, y: 0.55, w: 1.05, h: 1.05 });
    if (dae) s.addImage({ data: dae, x: 6.87, y: 0.55, w: 1.05, h: 1.05 });
    s.addText("স্বাগতম", { x: 2, y: 1.85, w: 9.333, h: 0.5, fontFace: SERIF, fontSize: 20, bold: true, color: "9A7B1A", align: "center" });
    s.addText(p.institute, { x: 1, y: 2.35, w: 11.333, h: 0.95, fontFace: SERIF, fontSize: 42, bold: true, color: theme.dark.replace("#", ""), align: "center" });
    s.addText(p.institutePlace, { x: 1, y: 3.25, w: 11.333, h: 0.5, fontFace: SANS, fontSize: 20, color: "5B6B5E", align: "center" });
    s.addShape("rect", { x: 5.87, y: 3.95, w: 1.6, h: 0.035, fill: { color: theme.gold } });
    s.addShape("rect", { x: 0, y: 4.35, w: 13.333, h: 1.05, fill: { color: theme.primary } });
    s.addText(`মাঠ সংযুক্তি প্রশিক্ষণ ${p.year}`, { x: 1, y: 4.35, w: 11.333, h: 1.05, fontFace: SERIF, fontSize: 30, bold: true, color: "FFFFFF", align: "center", valign: "middle" });
    s.addText(p.office, { x: 1, y: 5.75, w: 11.333, h: 0.5, fontFace: SANS, fontSize: 19, color: "5B6B5E", align: "center" });
  }

  // ---------- Student info ----------
  {
    const s = pptx.addSlide();
    bg(s);
    if (dae) s.addImage({ data: dae, x: 11.55, y: 0.55, w: 0.85, h: 0.85 });
    s.addText("উপস্থাপনায়", { x: 1.55, y: 0.75, w: 10.23, h: 0.5, fontFace: SERIF, fontSize: 17, bold: true, color: "9A7B1A", align: "left" });
    s.addText("শিক্ষার্থীর তথ্য", { x: 1.55, y: 1.2, w: 10.23, h: 0.8, fontFace: SERIF, fontSize: 32, bold: true, color: theme.dark.replace("#", ""), align: "left" });
    s.addShape("rect", { x: 1.57, y: 2.05, w: 1.6, h: 0.035, fill: { color: theme.gold } });
    s.addShape("rect", { x: 1.55, y: 2.45, w: 10.23, h: 3.25, fill: { color: "F7FAF7" }, line: { color: "D8E2D8", width: 1 } });
    const rows: [string, string][] = [
      ["নাম", p.studentName || "—"],
      ["রোল", p.roll || "—"],
      ["রেজি", p.regNo || "—"],
      ["সেশন", p.session || "—"],
    ];
    let y = 2.45;
    rows.forEach(([label, value], i) => {
      s.addText(label, { x: 2.05, y: y + 0.14, w: 1.9, h: 0.55, fontFace: SANS, fontSize: 20, bold: true, color: theme.primary.replace("#", ""), align: "left", valign: "middle" });
      s.addText(":", { x: 4.05, y: y + 0.14, w: 0.4, h: 0.55, fontFace: SANS, fontSize: 20, color: "5B6B5E", valign: "middle" });
      s.addText(value, { x: 4.55, y: y + 0.14, w: 6.5, h: 0.55, fontFace: SERIF, fontSize: 20, color: "1F2937", valign: "middle" });
      if (i < rows.length - 1) {
        s.addShape("rect", { x: 2.05, y: y + 0.81, w: 9.23, h: 0.014, fill: { color: "D8E2D8" } });
      }
      y += 0.8125;
    });
    s.addText(`মাঠ সংযুক্তি প্রশিক্ষণ ${p.year}  •  ${p.office}`, { x: 1.55, y: 6.05, w: 10.23, h: 0.5, fontFace: SANS, fontSize: 15, color: "5B6B5E", align: "center" });
  }

  // ---------- Area ----------
  {
    const s = pptx.addSlide();
    bg(s);
    s.addText("এলাকার পরিচিতি", { x: 1.55, y: 0.75, w: 10.23, h: 0.8, fontFace: SERIF, fontSize: 32, bold: true, color: theme.dark.replace("#", ""), align: "left" });
    s.addShape("rect", { x: 1.57, y: 1.6, w: 1.6, h: 0.035, fill: { color: theme.gold } });
    s.addText(`মাঠ সংযুক্তি প্রশিক্ষণ ${p.year}`, { x: 1.55, y: 1.85, w: 10.23, h: 0.5, fontFace: SANS, fontSize: 18, color: "5B6B5E", align: "left" });
    const rows: [string, string][] = [
      ["ইউনিয়ন", p.area.unionCount || "—"],
      ["উপজেলার আয়তন", p.area.upazilaArea || "—"],
      ["ইউনিয়ন", p.area.unionName || "—"],
      ["ব্লক", p.area.blockName || "—"],
      ["আয়তন", p.area.blockArea || "—"],
      ["গ্রাম", p.area.villages || "—"],
    ];
    let y = 2.6;
    rows.forEach(([label, value]) => {
      s.addText(label, { x: 2.0, y, w: 3.2, h: 0.5, fontFace: SANS, fontSize: 18, bold: true, color: theme.primary.replace("#", ""), valign: "middle" });
      s.addText(":", { x: 5.2, y, w: 0.4, h: 0.5, fontFace: SANS, fontSize: 18, color: "5B6B5E", valign: "middle" });
      s.addText(value, { x: 5.7, y, w: 6.0, h: 0.5, fontFace: SERIF, fontSize: 18, color: "1F2937", valign: "middle" });
      y += 0.62;
    });
  }

  // ---------- Section slides — one slide per task, in unit order ----------
  for (const { unitNo, section } of sectionSlides(p)) {
    const chunks: Photo[][] = [];
    for (let i = 0; i < section.photos.length; i += 4) {
      chunks.push(section.photos.slice(i, i + 4));
    }
    if (chunks.length === 0) chunks.push([]);
    for (let ci = 0; ci < chunks.length; ci++) {
      const photos = chunks[ci];
      const s = pptx.addSlide();
      bg(s);
      const label =
        `ইউনিট-${unitNo}` +
        (section.date ? `  •  ${toBengaliDigits(section.date)}` : "") +
        (chunks.length > 1 ? `  •  ছবি ${ci + 1}/${chunks.length}` : "");
      s.addText(label, { x: 1.0, y: 0.6, w: 11.33, h: 0.45, fontFace: SANS, fontSize: 16, bold: true, color: "9A7B1A", align: "left" });
      s.addText(section.title || "কাজ", { x: 1.0, y: 1.05, w: 11.33, h: 0.9, fontFace: SERIF, fontSize: 28, bold: true, color: theme.dark.replace("#", ""), align: "left" });
      s.addShape("rect", { x: 1.02, y: 1.95, w: 1.6, h: 0.035, fill: { color: theme.gold } });
      const showDesc = ci === 0 && section.description.trim();
      if (showDesc) {
        s.addText(section.description, { x: 1.0, y: 2.15, w: 11.33, h: 0.7, fontFace: SANS, fontSize: 16, color: "374151", align: "left" });
      }
      const dataUrls: (string | null)[] = [];
      for (const ph of photos) dataUrls.push(await toDataUrl(ph.url));
      const top = showDesc ? 3.0 : 2.35;
      const availH = 7.1 - top;
      if (photos.length === 1 && dataUrls[0]) {
        s.addImage({ data: dataUrls[0], x: 3.42, y: top, w: 6.5, h: Math.min(availH, 3.66), sizing: { type: "contain", w: 6.5, h: Math.min(availH, 3.66) } });
        if (photos[0].caption) {
          s.addText(photos[0].caption, { x: 3.42, y: top + Math.min(availH, 3.66) + 0.08, w: 6.5, h: 0.4, fontFace: SANS, fontSize: 14, color: "5B6B5E", align: "center" });
        }
      } else if (photos.length >= 2) {
        const cols = 2;
        const rows = Math.ceil(photos.length / cols);
        const cw = 11.33 / cols;
        const ch = availH / rows;
        photos.forEach((ph, i) => {
          const d = dataUrls[i];
          if (!d) return;
          const cx = 1.0 + (i % cols) * cw;
          const cy = top + Math.floor(i / cols) * ch;
          const iw = cw - 0.2;
          const ih = ch - (ph.caption ? 0.55 : 0.2);
          s.addImage({ data: d, x: cx + 0.1, y: cy + 0.1, w: iw, h: Math.max(0.5, ih), sizing: { type: "contain", w: iw, h: Math.max(0.5, ih) } });
          if (ph.caption) {
            s.addText(ph.caption, { x: cx + 0.1, y: cy + 0.1 + Math.max(0.5, ih) + 0.05, w: iw, h: 0.4, fontFace: SANS, fontSize: 13, color: "5B6B5E", align: "center" });
          }
        });
      }
    }
  }
  void hexToRgb;

  const name = safeDownloadName(p.studentName || "presentation");
  await pptx.writeFile({ fileName: `${name}_ডেমো.pptx` });
}

"use client";

import type { Presentation, Section } from "@/lib/types";
import { sectionSlides, toBengaliDigits } from "@/lib/types";
import { themeById } from "@/lib/themes";

/** HTML mockups of the slides, using the chosen theme. */
export default function SlidePreview({ p }: { p: Presentation }) {
  const theme = themeById(p.theme);

  const Slide = ({ children, label }: { children: React.ReactNode; label: string }) => (
    <div className="mb-6">
      <p className="mb-2 text-sm font-semibold text-gray-500">{label}</p>
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="absolute inset-x-0 top-0 h-1.5" style={{ background: theme.primary }} />
        <div className="absolute inset-x-0 top-1.5 h-0.5" style={{ background: theme.gold }} />
        <div className="absolute inset-x-0 bottom-0 h-3" style={{ background: theme.primary }} />
        <div className="absolute inset-x-0 bottom-3 h-0.5" style={{ background: theme.gold }} />
        <div className="absolute inset-0 flex flex-col px-8 py-6">{children}</div>
      </div>
    </div>
  );

  const slides = sectionSlides(p);

  /** One mockup slide for a section (or one chunk of its photos). */
  const SectionSlide = ({
    unitNo,
    section,
    photos,
    chunkNo,
    chunks,
    label,
  }: {
    unitNo: number;
    section: Section;
    photos: Section["photos"];
    chunkNo: number;
    chunks: number;
    label: string;
  }) => (
    <Slide label={label}>
      <p className="text-xs font-bold" style={{ color: "#9A7B1A" }}>
        ইউনিট-{unitNo}
        {section.date ? `  •  ${toBengaliDigits(section.date)}` : ""}
        {chunks > 1 ? `  •  ছবি ${chunkNo}/${chunks}` : ""}
      </p>
      <p className="font-serif-bn mt-0.5 line-clamp-2 text-xl font-bold leading-snug" style={{ color: theme.dark }}>
        {section.title || `কাজ`}
      </p>
      <div className="my-2 h-0.5 w-14" style={{ background: theme.gold }} />
      {chunkNo === 1 && section.description.trim() && (
        <p className="line-clamp-2 text-sm text-gray-600">{section.description}</p>
      )}
      {photos.length > 0 ? (
        <div
          className={`mt-2 grid flex-1 gap-2 ${
            photos.length === 1 ? "grid-cols-1" : "grid-cols-2"
          }`}
        >
          {photos.map((ph) => (
            <figure key={ph.id} className="relative min-h-0 overflow-hidden rounded-lg bg-gray-100">
              <img src={ph.url} alt={ph.caption || ph.fileName} className="h-full w-full object-cover" />
              {ph.caption && (
                <figcaption className="absolute inset-x-0 bottom-0 bg-black/60 px-2 py-1 text-center text-[11px] text-white">
                  {ph.caption}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      ) : (
        <p className="mt-3 rounded-lg border border-dashed border-gray-300 px-3 py-6 text-center text-sm text-gray-400">
          এই কাজে এখনো ছবি দেওয়া হয়নি
        </p>
      )}
    </Slide>
  );

  return (
    <div>
      {/* Cover */}
      <Slide label="প্রচ্ছদ">
        <div className="flex items-center justify-center gap-4 pt-2">
          <img src="/govt-logo.png" alt="" className="h-14 w-14 rounded-full object-cover" />
          <img src="/dae-logo.png" alt="" className="h-14 w-14 rounded-full object-cover" />
        </div>
        <p className="mt-3 text-center text-sm font-bold" style={{ color: "#9A7B1A" }}>
          স্বাগতম
        </p>
        <p className="font-serif-bn mt-1 text-center text-3xl font-bold" style={{ color: theme.dark }}>
          {p.institute}
        </p>
        <p className="mt-1 text-center text-sm text-gray-500">{p.institutePlace}</p>
        <div className="mx-auto my-3 h-0.5 w-16" style={{ background: theme.gold }} />
        <div className="-mx-8 px-8 py-2.5 text-center" style={{ background: theme.primary }}>
          <p className="font-serif-bn text-xl font-bold text-white">
            মাঠ সংযুক্তি প্রশিক্ষণ {p.year}
          </p>
        </div>
        <p className="mt-3 text-center text-sm text-gray-500">{p.office}</p>
      </Slide>

      {/* Student info */}
      <Slide label="শিক্ষার্থীর তথ্য">
        <p className="text-sm font-bold" style={{ color: "#9A7B1A" }}>উপস্থাপনায়</p>
        <p className="font-serif-bn mt-1 text-2xl font-bold" style={{ color: theme.dark }}>
          শিক্ষার্থীর তথ্য
        </p>
        <div className="my-2 h-0.5 w-14" style={{ background: theme.gold }} />
        <div className="rounded-lg border border-gray-200 bg-[#F7FAF7] px-5 py-2">
          {(
            [
              ["নাম", p.studentName],
              ["রোল", p.roll],
              ["রেজি", p.regNo],
              ["সেশন", p.session],
            ] as [string, string][]
          ).map(([label, value], i, arr) => (
            <div
              key={label}
              className={`flex items-center gap-3 py-1.5 ${i < arr.length - 1 ? "border-b border-gray-200" : ""}`}
            >
              <span className="w-16 font-bold" style={{ color: theme.primary }}>{label}</span>
              <span className="text-gray-400">:</span>
              <span className="font-serif-bn text-gray-800">{value || "—"}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-center text-xs text-gray-500">
          মাঠ সংযুক্তি প্রশিক্ষণ {p.year} • {p.office}
        </p>
      </Slide>

      {/* Area */}
      <Slide label="এলাকার পরিচিতি">
        <p className="font-serif-bn text-2xl font-bold" style={{ color: theme.dark }}>
          এলাকার পরিচিতি
        </p>
        <div className="my-2 h-0.5 w-14" style={{ background: theme.gold }} />
        <div className="mt-1 space-y-1.5">
          {(
            [
              ["ইউনিয়ন", p.area.unionCount],
              ["উপজেলার আয়তন", p.area.upazilaArea],
              ["ইউনিয়ন", p.area.unionName],
              ["ব্লক", p.area.blockName],
              ["আয়তন", p.area.blockArea],
              ["গ্রাম", p.area.villages],
            ] as [string, string][]
          ).map(([label, value]) => (
            <div key={label + value} className="flex gap-3 text-sm">
              <span className="w-32 shrink-0 font-bold" style={{ color: theme.primary }}>{label}</span>
              <span className="text-gray-400">:</span>
              <span className="font-serif-bn text-gray-800">{value || "—"}</span>
            </div>
          ))}
        </div>
      </Slide>

      {/* Section slides — one slide per task, in unit order. */}
      {slides.flatMap(({ unitNo, section }) => {
        const chunks: Section["photos"][] = [];
        for (let i = 0; i < section.photos.length; i += 4) {
          chunks.push(section.photos.slice(i, i + 4));
        }
        if (chunks.length === 0) chunks.push([]);
        return chunks.map((photos, ci) => (
          <SectionSlide
            key={`${unitNo}-${section.id}-${ci}`}
            unitNo={unitNo}
            section={section}
            photos={photos}
            chunkNo={ci + 1}
            chunks={chunks.length}
            label={`ইউনিট-${unitNo}: ${section.title || "কাজ"}${chunks.length > 1 ? ` (${ci + 1}/${chunks.length})` : ""}`}
          />
        ));
      })}
      {slides.length === 0 && (
        <p className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-8 text-center text-sm text-gray-500">
          কোনো কাজ এখনো যোগ করা হয়নি — “২. ইউনিট” ধাপে গিয়ে ইউনিটের ভেতরে কাজ
          (সেকশন) যোগ করুন।
        </p>
      )}
    </div>
  );
}

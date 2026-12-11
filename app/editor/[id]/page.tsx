"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import type { Presentation, Section } from "@/lib/types";
import { filledUnitCount, MIN_FILLED_UNITS, photoCount, sectionCount, sectionFilled, toBengaliDigits } from "@/lib/types";
import { THEMES, COVER_DESIGNS, themeById } from "@/lib/themes";
import SlidePreview from "@/components/SlidePreview";
import { useGuide } from "@/components/GuideProvider";
import { EDITOR_GUIDE_STEPS, type GuideStep } from "@/lib/guide";
import { buildDemoPptx } from "@/lib/demo-pptx";

const STEPS = ["১. তথ্য", "২. ইউনিট", "৩. ডিজাইন", "৪. প্রিভিউ"];
const ADMIN_WHATSAPP = "8801902078035";

export default function Editor() {
  const params = useParams();
  const id = String(params.id);
  const [p, setP] = useState<Presentation | null>(null);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [openUnit, setOpenUnit] = useState<number | null>(1);
  const [uploading, setUploading] = useState<string | null>(null);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [duplicateInfo, setDuplicateInfo] = useState<{
    message: string;
    existingId: string;
    existingName: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [isOwner, setIsOwner] = useState(true);
  const guide = useGuide();
  /** Explicit collapse state per section. Default: filled sections start collapsed. */
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editGen = useRef(0);
  const pRef = useRef<Presentation | null>(null);
  const guideAutoStarted = useRef(false);

  useEffect(() => {
    pRef.current = p;
  }, [p]);

  // The guide auto-plays (once per session) when the editor opens, and the
  // header mic button starts this page's guide when none is running.
  useEffect(() => {
    guide.registerDefault(EDITOR_GUIDE_STEPS, handleGuideStep);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guide]);

  useEffect(() => {
    fetch(`/api/presentations/${id}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.presentation) setP(d.presentation);
        setIsOwner(d.isOwner !== false);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  const save = useCallback(
    (next: Presentation, gen?: number) => {
      setSaveState("saving");
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(async () => {
        try {
          const res = await fetch(`/api/presentations/${id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(next),
          });
          const data = await res.json().catch(() => ({}));
          setSaveState(res.ok ? "saved" : "error");
          // Apply the server copy (it may have renamed photos after a
          // section-title change). When no newer edit happened, take the
          // whole server copy. When a newer edit DID happen while this save
          // was in flight, the full copy is stale — but the server's photo
          // renames still happened, so merge just the photo file names and
          // URLs into the current state. Without this merge the local state
          // would keep pointing at old file names the server already
          // renamed (and deleted), leaving broken photo links.
          if (res.ok && data.presentation) {
            const server = data.presentation as Presentation;
            if (gen !== undefined && gen === editGen.current) {
              setP(server);
            } else {
              const serverPhotos = new Map<string, { fileName: string; url: string }>();
              for (const u of server.units)
                for (const s of u.sections)
                  for (const ph of s.photos)
                    serverPhotos.set(ph.id, { fileName: ph.fileName, url: ph.url });
              setP((cur) => {
                if (!cur) return cur;
                return {
                  ...cur,
                  units: cur.units.map((u) => ({
                    ...u,
                    sections: u.sections.map((s) => ({
                      ...s,
                      photos: s.photos.map((ph) => {
                        const sp = serverPhotos.get(ph.id);
                        return sp ? { ...ph, fileName: sp.fileName, url: sp.url } : ph;
                      }),
                    })),
                  })),
                };
              });
            }
          }
        } catch {
          setSaveState("error");
        }
      }, 700);
    },
    [id]
  );

  const update = useCallback(
    (fn: (prev: Presentation) => Presentation) => {
      if (!isOwner) return;
      const gen = ++editGen.current;
      setP((prev) => {
        if (!prev) return prev;
        const next = fn(prev);
        if (next.status === "submitted") next.status = "draft";
        save(next, gen);
        return next;
      });
    },
    [save, isOwner]
  );

  /** Audio-guide step activation: switch tab / open unit / expand section. */
  const handleGuideStep = useCallback((guideStep: GuideStep) => {
    if (guideStep.gotoStep !== undefined) setStep(guideStep.gotoStep);
    if (guideStep.openUnit) setOpenUnit(guideStep.openUnit);
    if (
      guideStep.id === "section-title" ||
      guideStep.id === "description" ||
      guideStep.id === "photos"
    ) {
      const first = pRef.current?.units[0]?.sections[0];
      if (first) setCollapsed((prev) => ({ ...prev, [first.id]: false }));
    }
  }, []);

  // Auto-play the editor guide once per session, when the editor has loaded.
  useEffect(() => {
    if (loading || !p || guideAutoStarted.current) return;
    let dismissed = false;
    try {
      dismissed =
        sessionStorage.getItem("guide:dismissed") === "1" ||
        sessionStorage.getItem("guide:editor:auto") === "1";
    } catch {
      // ignore
    }
    if (dismissed) return;
    guideAutoStarted.current = true;
    try {
      sessionStorage.setItem("guide:editor:auto", "1");
    } catch {
      // ignore
    }
    guide.startGuide(EDITOR_GUIDE_STEPS, handleGuideStep);
  }, [loading, p, guide, handleGuideStep]);

  function mapSection(
    prev: Presentation,
    unitNo: number,
    sectionId: string,
    fn: (s: Section) => Section
  ): Presentation {
    return {
      ...prev,
      units: prev.units.map((u) =>
        u.no === unitNo
          ? { ...u, sections: u.sections.map((s) => (s.id === sectionId ? fn(s) : s)) }
          : u
      ),
    };
  }

  function addSection(unitNo: number) {
    if (!isOwner) return;
    const section: Section = {
      id: crypto.randomUUID(),
      title: "",
      date: "",
      description: "",
      photos: [],
    };
    // A brand-new section starts expanded so the user can fill it in.
    setCollapsed((prev) => ({ ...prev, [section.id]: false }));
    update((prev) => ({
      ...prev,
      units: prev.units.map((u) =>
        u.no === unitNo ? { ...u, sections: [...u.sections, section] } : u
      ),
    }));
    // The guide waits at the "add-section" step until the user presses + :
    // move it on to the section-title step now — but only for unit 1, which
    // is the unit the guide is narrating. A + press in another unit leaves
    // the guide alone (it is already past that step there).
    if (unitNo === 1 && guide.currentStep?.id === "add-section") {
      guide.advanceGuide();
    }
  }

  async function deleteSection(unitNo: number, sectionId: string, title: string) {
    if (!isOwner) return;
    if (!confirm(`"${title || "এই কাজ"}" সেকশনটি মুছে ফেলবেন? এর সব ছবিও মুছে যাবে।`)) return;
    await fetch(`/api/presentations/${id}/sections?sectionId=${sectionId}`, { method: "DELETE" });
    update((prev) => ({
      ...prev,
      units: prev.units.map((u) =>
        u.no === unitNo ? { ...u, sections: u.sections.filter((s) => s.id !== sectionId) } : u
      ),
    }));
  }

  async function uploadPhotos(unitNo: number, sectionId: string, files: FileList | null) {
    if (!files || files.length === 0 || !p || !isOwner) return;
    setUploading(sectionId);
    for (const file of Array.from(files)) {
      const form = new FormData();
      form.append("file", file);
      form.append("unitNo", String(unitNo));
      form.append("sectionId", sectionId);
      const res = await fetch(`/api/presentations/${id}/photos`, { method: "POST", body: form });
      const data = await res.json();
      if (res.ok && data.photo) {
        setP((prev) => {
          if (!prev) return prev;
          const next = mapSection(prev, unitNo, sectionId, (s) => ({
            ...s,
            photos: [...s.photos, data.photo],
          }));
          if (next.status === "submitted") next.status = "draft";
          return next;
        });
      } else {
        alert(data.error || "ছবি আপলোড হয়নি।");
      }
    }
    setUploading(null);
  }

  async function deletePhoto(unitNo: number, sectionId: string, photoId: string) {
    if (!isOwner) return;
    if (!confirm("এই ছবিটি মুছে ফেলবেন?")) return;
    await fetch(`/api/presentations/${id}/photos?photoId=${photoId}`, { method: "DELETE" });
    update((prev) =>
      mapSection(prev, unitNo, sectionId, (s) => ({
        ...s,
        photos: s.photos.filter((ph) => ph.id !== photoId),
      }))
    );
  }

  function movePhoto(unitNo: number, sectionId: string, photoId: string, dir: -1 | 1) {
    update((prev) =>
      mapSection(prev, unitNo, sectionId, (s) => {
        const photos = [...s.photos];
        const i = photos.findIndex((ph) => ph.id === photoId);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= photos.length) return s;
        [photos[i], photos[j]] = [photos[j], photos[i]];
        return { ...s, photos };
      })
    );
  }

  async function submit() {
    if (!p || !isOwner) return;
    setSubmitting(true);
    const res = await fetch(`/api/presentations/${id}/submit`, { method: "POST" });
    const data = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      setConfirmOpen(false);
      // One submission per roll: the server blocks a second submission
      // with the same roll and names the existing one — offer to edit it.
      if (data.existingId) {
        setDuplicateInfo({
          message: data.error || "এই রোল নম্বরে ইতিমধ্যে জমা দেওয়া হয়েছে।",
          existingId: data.existingId,
          existingName: data.existingName || "",
        });
      } else {
        alert(data.error || "জমা দেওয়া যায়নি।");
      }
      return;
    }
    setConfirmOpen(false);
    setP(data.presentation);
    setSubmitOpen(true);
    // Play the post-submit audio: how the user will get the file (unless muted).
    guide.playAfterSubmit();
  }

  // ---- Submit confirmation: what is still missing? ----
  // The dialog lists, in big clear text, the student-info fields not
  // filled and the units with no work, and asks whether to submit without
  // them. Too empty (fewer than MIN_FILLED_UNITS units done, or name/roll
  // missing) is NOT accepted at all — only the "go back and complete" path.
  const missingInfo: string[] = [];
  if (p) {
    if (!p.studentName.trim()) missingInfo.push("শিক্ষার্থীর নাম");
    if (!p.roll.trim()) missingInfo.push("রোল নম্বর");
    if (!p.regNo.trim()) missingInfo.push("রেজিস্ট্রেশন নম্বর");
    if (!p.session.trim()) missingInfo.push("সেশন");
  }
  const emptyUnits: number[] = p
    ? p.units.filter((u) => !u.sections.some(sectionFilled)).map((u) => u.no)
    : [];
  const filledUnits = p ? 16 - emptyUnits.length : 0;
  const submitBlocked =
    missingInfo.includes("শিক্ষার্থীর নাম") ||
    missingInfo.includes("রোল নম্বর") ||
    filledUnits < MIN_FILLED_UNITS;

  function goBackAndComplete() {
    setConfirmOpen(false);
    // Take the user straight to what is missing: info first, else units.
    if (missingInfo.length > 0) {
      setStep(0);
      guide.jumpGuideToTab(0);
    } else {
      setStep(1);
      guide.jumpGuideToTab(1);
    }
  }

  // Highlighted submit call-to-action at the bottom of EVERY step page,
  // in normal document flow — never sticky or floating, never covering a
  // form field. The dark-green panel with a gold button stands out so the
  // user can always find it; it opens the same confirmation dialog as the
  // Preview step's button. (ডেমো ডাউনলোড stays only at the Preview end.)
  function submitCTA() {
    if (!p) return null;
    return (
      <div className="mt-8 rounded-3xl bg-gradient-to-r from-[#123D16] via-[#1B5E20] to-[#123D16] p-5 shadow-[0_12px_36px_rgba(18,61,22,0.28)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="font-serif-bn text-xl font-bold text-white">জমা দিতে প্রস্তুত?</h3>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-green-100">
              {filledUnits} / ১৬টি ইউনিটে কাজ আছে • {sectionCount(p)}টি কাজ • {photoCount(p)}টি ছবি — কিছু বাকি থাকলে জমা দেওয়ার আগে জানিয়ে দেওয়া হবে।
            </p>
          </div>
          <button
            onClick={() => setConfirmOpen(true)}
            disabled={submitting}
            className="btn-gold px-7 py-3 text-base"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            {submitting ? "জমা হচ্ছে…" : p.status === "submitted" ? "আবার জমা দিন" : "জমা দিন"}
          </button>
        </div>
      </div>
    );
  }

  async function downloadDemo() {
    if (!p) return;
    setDemoBusy(true);
    try {
      await buildDemoPptx(p);
    } catch {
      alert("ডেমো তৈরি করা যায়নি। পরে আবার চেষ্টা করুন।");
    }
    setDemoBusy(false);
  }

  if (loading) return <p className="text-gray-500">লোড হচ্ছে…</p>;
  if (!p) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center">
        <p className="font-serif-bn text-lg font-bold">প্রেজেন্টেশন পাওয়া যায়নি।</p>
        <Link href="/" className="mt-4 inline-block text-[#1B5E20] underline">
          তালিকায় ফিরুন
        </Link>
      </div>
    );
  }

  // Read-only view: someone else's submitted presentation (admin view).
  if (!isOwner) {
    return (
      <div>
        <Link href="/" className="text-sm text-[#1B5E20] hover:underline">
          ← সব প্রেজেন্টেশন
        </Link>
        <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          এটি অন্যের জমা দেওয়া প্রেজেন্টেশন — শুধু দেখা যাবে, বদলানো যাবে না।
        </div>
        <div className="mt-4 rounded-2xl bg-white p-6 shadow-sm">
          <h1 className="font-serif-bn text-2xl font-bold text-[#123D16]">
            {p.studentName || "নাম লেখা হয়নি"}
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            রোল: {p.roll || "—"} • রেজি: {p.regNo || "—"} • সেশন: {p.session || "—"}
          </p>
          <p className="mt-2 text-sm text-gray-600">
            {filledUnitCount(p)} / ১৬টি ইউনিট • {sectionCount(p)}টি কাজ • {photoCount(p)}টি ছবি •{" "}
            {p.status === "submitted" ? (
              <span className="font-bold text-green-700">জমা হয়েছে</span>
            ) : (
              <span className="font-bold text-amber-700">খসড়া</span>
            )}
          </p>
        </div>
        <div className="mt-5">
          <SlidePreview p={p} />
        </div>
      </div>
    );
  }

  const theme = themeById(p.theme);
  const waText = `আসসালামু আলাইকুম, আমার প্রেজেন্টেশন তৈরির জন্য অ্যাপে অনুরোধ পাঠানো হয়েছিল। আমার প্রেজেন্টেশনের নাম: ${p.studentName || "—"}, রোল: ${p.roll || "—"}, সেশন: ${p.session || "—"}। দয়া করে একটু চেক করে দেখবেন।`;
  const waUrl = `https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(waText)}`;

  const inputCls =
    "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-gray-900 outline-none focus:border-[#1B5E20] focus:ring-2 focus:ring-[#1B5E20]/20";
  const labelCls = "mb-1 block text-sm font-semibold text-gray-700";

  return (
    <div>
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/" className="text-sm text-[#1B5E20] hover:underline">
            ← সব প্রেজেন্টেশন
          </Link>
          <h1 className="font-serif-bn mt-1 text-2xl font-bold text-[#123D16]">
            {p.studentName || "নতুন প্রেজেন্টেশন"}
          </h1>
          <p className="text-sm text-gray-500">
            {filledUnitCount(p)} / ১৬টি ইউনিট • {sectionCount(p)}টি কাজ • {photoCount(p)}টি ছবি •{" "}
            {p.status === "submitted" ? (
              <span className="font-bold text-green-700">জমা হয়েছে</span>
            ) : (
              <span className="font-bold text-amber-700">খসড়া</span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => guide.startGuide(EDITOR_GUIDE_STEPS, handleGuideStep)}
            className="btn-ghost px-3 py-1.5 text-xs"
          >
            🔊 গাইড শুনুন
          </button>
          <span className="text-sm text-gray-500">
            {saveState === "saving" ? "সংরক্ষণ হচ্ছে…" : saveState === "error" ? "সংরক্ষণ হয়নি!" : "✓ সব সংরক্ষিত"}
          </span>
        </div>
      </div>

      {/* Steps */}
      <div className="mb-6 flex gap-2 overflow-x-auto">
        {STEPS.map((label, i) => (
          <button
            key={label}
            data-guide={`step-${i}`}
            onClick={() => {
              setStep(i);
              // Keep the guide in step with the tab the user opened.
              guide.jumpGuideToTab(i);
            }}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${
              step === i
                ? "bg-[#1B5E20] text-white shadow"
                : i < step
                  ? "bg-green-100 text-green-900"
                  : "bg-white text-gray-600 ring-1 ring-gray-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* STEP 1 — Info */}
      {step === 0 && (
        <div className="rounded-2xl bg-white p-6 shadow-sm" data-guide="step-info">
          <h2 className="font-serif-bn text-xl font-bold text-gray-900">শিক্ষার্থীর তথ্য</h2>
          <p className="mt-1 text-sm text-gray-500">
            এই তথ্য দিয়েই প্রচ্ছদ ও তথ্যের স্লাইড তৈরি হবে।
          </p>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div>
              <label className={labelCls}>শিক্ষার্থীর নাম *</label>
              <input className={inputCls} value={p.studentName}
                onChange={(e) => update((e2) => ({ ...e2, studentName: e.target.value }))}
                placeholder="যেমন: আবিদ হোসেন দুলোক" />
            </div>
            <div>
              <label className={labelCls}>রোল *</label>
              <input className={inputCls} value={p.roll}
                onChange={(e) => update((e2) => ({ ...e2, roll: e.target.value }))}
                placeholder="যেমন: ২৫৩৪২৬" />
            </div>
            <div>
              <label className={labelCls}>রেজি নম্বর</label>
              <input className={inputCls} value={p.regNo}
                onChange={(e) => update((e2) => ({ ...e2, regNo: e.target.value }))}
                placeholder="যেমন: ২৩০০২০৮৯৩৯" />
            </div>
            <div>
              <label className={labelCls}>সেশন</label>
              <input className={inputCls} value={p.session}
                onChange={(e) => update((e2) => ({ ...e2, session: e.target.value }))}
                placeholder="যেমন: ২০২১–২০২২" />
            </div>
            <div>
              <label className={labelCls}>বছর</label>
              <input className={inputCls} value={p.year}
                onChange={(e) => update((e2) => ({ ...e2, year: e.target.value }))} />
            </div>
          </div>

          <h3 className="font-serif-bn mt-8 text-lg font-bold text-gray-900">প্রতিষ্ঠান ও অফিস</h3>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label className={labelCls}>প্রতিষ্ঠান</label>
              <input className={inputCls} value={p.institute}
                onChange={(e) => update((e2) => ({ ...e2, institute: e.target.value }))} />
            </div>
            <div>
              <label className={labelCls}>প্রতিষ্ঠানের ঠিকানা</label>
              <input className={inputCls} value={p.institutePlace}
                onChange={(e) => update((e2) => ({ ...e2, institutePlace: e.target.value }))} />
            </div>
            <div className="md:col-span-2">
              <label className={labelCls}>উপজেলা কৃষি অফিস</label>
              <input className={inputCls} value={p.office}
                onChange={(e) => update((e2) => ({ ...e2, office: e.target.value }))} />
            </div>
          </div>

          <h3 className="font-serif-bn mt-8 text-lg font-bold text-gray-900">এলাকার পরিচিতি</h3>
          <p className="mt-1 text-sm text-gray-500">এই তথ্য দিয়ে “এলাকার পরিচিতি” স্লাইড তৈরি হবে।</p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label className={labelCls}>ইউনিয়ন (সংখ্যা)</label>
              <input className={inputCls} value={p.area.unionCount}
                onChange={(e) => update((e2) => ({ ...e2, area: { ...e2.area, unionCount: e.target.value } }))}
                placeholder="যেমন: ১৪টি" />
            </div>
            <div>
              <label className={labelCls}>উপজেলার আয়তন</label>
              <input className={inputCls} value={p.area.upazilaArea}
                onChange={(e) => update((e2) => ({ ...e2, area: { ...e2.area, upazilaArea: e.target.value } }))}
                placeholder="যেমন: ৪৫৪.২৩ বর্গকিলোমিটার" />
            </div>
            <div>
              <label className={labelCls}>ইউনিয়ন (নাম)</label>
              <input className={inputCls} value={p.area.unionName}
                onChange={(e) => update((e2) => ({ ...e2, area: { ...e2.area, unionName: e.target.value } }))}
                placeholder="যেমন: ধামালিয়া" />
            </div>
            <div>
              <label className={labelCls}>ব্লক</label>
              <input className={inputCls} value={p.area.blockName}
                onChange={(e) => update((e2) => ({ ...e2, area: { ...e2.area, blockName: e.target.value } }))}
                placeholder="যেমন: বরুনা" />
            </div>
            <div>
              <label className={labelCls}>আয়তন (ব্লক)</label>
              <input className={inputCls} value={p.area.blockArea}
                onChange={(e) => update((e2) => ({ ...e2, area: { ...e2.area, blockArea: e.target.value } }))}
                placeholder="যেমন: ৪৭৩ হেক্টর" />
            </div>
            <div>
              <label className={labelCls}>গ্রাম</label>
              <input className={inputCls} value={p.area.villages}
                onChange={(e) => update((e2) => ({ ...e2, area: { ...e2.area, villages: e.target.value } }))}
                placeholder="যেমন: বরুনা ও ছয়বাড়িয়া" />
            </div>
          </div>

          <button onClick={() => { setStep(1); guide.jumpGuideToTab(1); }}
            className="btn-primary mt-8 px-6 py-3">
            পরের ধাপ: ইউনিট →
          </button>
          {submitCTA()}
        </div>
      )}

      {/* STEP 2 — Units & sections */}
      {step === 1 && (
        <div>
          <div className="mb-4 rounded-2xl bg-white p-5 shadow-sm">
            <p className="text-sm leading-relaxed text-gray-600">
              একটা ইউনিটের ভেতরে অনেকগুলো আলাদা কাজ থাকে — প্রতিটা কাজ আলাদা দিনে করা হয়।
              তাই প্রতিটা ইউনিটের ভেতরে <b>+ বোতাম</b> চেপে যতগুলো কাজ করেছেন, ততগুলো{" "}
              <b>সেকশন</b> যোগ করুন। প্রতিটা সেকশনের নিজের শিরোনাম, তারিখ আর সেই কাজের ছবি
              থাকবে। প্রেজেন্টেশনে প্রতিটা সেকশন নিজের আলাদা স্লাইড হবে। কোনো ইউনিটে কাজ না
              করলে সেখানে কিছু দিতে হবে না — সেই ইউনিটের কোনো স্লাইড হবে না।
            </p>
            <p className="mt-2 text-sm text-gray-600">
              ছবির আসল নাম যাই হোক না কেন, অ্যাপ নিজে থেকে সেটাকে সেকশনের নামে চিহ্নিত করবে —
              যেমন ইউনিট ১ এর “পার্চিং” কাজের ছবি হলে{" "}
              <code className="rounded bg-gray-100 px-1 font-semibold">unit-1-পার্চিং-1.jpg</code>।
            </p>
          </div>
          {p.units.map((u) => {
            const open = openUnit === u.no;
            const secCount = u.sections.length;
            const unitPhotos = u.sections.reduce((n, s) => n + s.photos.length, 0);
            return (
              <div key={u.no} data-guide={`unit-${u.no}`} className="mb-3 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-100">
                <button
                  onClick={() => setOpenUnit(open ? null : u.no)}
                  className="flex w-full items-center justify-between px-5 py-4 text-left"
                >
                  <span className="min-w-0">
                    <span className="text-sm font-bold" style={{ color: theme.primary }}>
                      ইউনিট-{u.no}
                    </span>
                    <span className="ml-2 text-sm text-gray-500">
                      {secCount === 0
                        ? "কোনো কাজ যোগ করা হয়নি"
                        : `${secCount}টি কাজ • ${unitPhotos}টি ছবি`}
                    </span>
                  </span>
                  <span className="text-gray-400">{open ? "▲" : "▼"}</span>
                </button>
                {open && (
                  <div className="border-t border-gray-100 px-5 py-4">
                    {u.sections.length === 0 && (
                      <p className="rounded-xl border border-dashed border-gray-300 px-4 py-5 text-center text-sm text-gray-500">
                        এই ইউনিটে কোনো কাজ করা হয়নি? তাহলে কিছু করতে হবে না — নিচের বোতাম
                        চেপে শুধু যে কাজগুলো করেছেন সেগুলো যোগ করুন।
                      </p>
                    )}
                    {u.sections.map((s, si) => {
                      const isCollapsed =
                        collapsed[s.id] ?? (s.title.trim() !== "" || s.photos.length > 0);
                      const shownTitle = s.title.trim() || `কাজ ${si + 1}`;
                      const isFirstSection = u.no === 1 && si === 0;
                      return (
                        <div key={s.id} className="mb-4 overflow-hidden rounded-xl border border-gray-200 bg-[#F7FAF7]">
                          <div className="flex items-center gap-1 px-2 py-1">
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsed((prev) => ({ ...prev, [s.id]: !isCollapsed }))
                              }
                              className="flex min-w-0 flex-1 items-center justify-between px-2 py-2 text-left"
                              aria-expanded={!isCollapsed}
                            >
                              <span className="min-w-0">
                                <span className="font-serif-bn text-base font-bold text-gray-900">
                                  {shownTitle}
                                </span>
                                <span className="ml-2 text-xs text-gray-500">
                                  {s.photos.length > 0 ? `${s.photos.length}টি ছবি` : "ছবি নেই"}
                                  {s.date ? ` • ${toBengaliDigits(s.date)}` : ""}
                                </span>
                              </span>
                              <span className="shrink-0 text-gray-400">{isCollapsed ? "▶" : "▼"}</span>
                            </button>
                            <button
                              onClick={() => deleteSection(u.no, s.id, s.title)}
                              className="shrink-0 rounded bg-red-50 px-2 py-1 text-xs font-bold text-red-700 hover:bg-red-100"
                            >
                              ✕ মুছুন
                            </button>
                          </div>
                          {!isCollapsed && (
                            <div className="border-t border-gray-200 bg-white px-4 py-4">
                              <div>
                                <label className={labelCls}>কাজের শিরোনাম *</label>
                                <input
                                  className={inputCls}
                                  data-guide={isFirstSection ? "section-title" : undefined}
                                  value={s.title}
                                  onChange={(e) =>
                                    update((e2) =>
                                      mapSection(e2, u.no, s.id, (x) => ({ ...x, title: e.target.value }))
                                    )
                                  }
                                  placeholder="যেমন: পার্চিং"
                                />
                              </div>
                              <div className="mt-3">
                                <label className={labelCls}>তারিখ (যদি থাকে)</label>
                                <input
                                  type="date"
                                  className={`${inputCls} w-56`}
                                  value={s.date}
                                  onChange={(e) =>
                                    update((e2) =>
                                      mapSection(e2, u.no, s.id, (x) => ({ ...x, date: e.target.value }))
                                    )
                                  }
                                />
                              </div>
                              <label className={`${labelCls} mt-3`}>
                                বিবরণ (যদি কিছু লেখার থাকে — ২–৫ লাইন)
                              </label>
                              <textarea
                                rows={3}
                                className={inputCls}
                                data-guide={isFirstSection ? "section-description" : undefined}
                                value={s.description}
                                onChange={(e) =>
                                  update((e2) =>
                                    mapSection(e2, u.no, s.id, (x) => ({ ...x, description: e.target.value }))
                                  )
                                }
                                placeholder="এই কাজে কী করা হয়েছে, সংক্ষেপে লিখুন"
                              />
                              <div className="mt-4" data-guide={isFirstSection ? "section-photos" : undefined}>
                                <label className={labelCls}>এই কাজের ছবি যোগ করুন</label>
                                <label className="block cursor-pointer rounded-xl border-2 border-dashed border-gray-300 bg-white px-4 py-5 text-center text-sm text-gray-500 hover:border-[#1B5E20] hover:text-[#1B5E20]">
                                  {uploading === s.id
                                    ? "আপলোড হচ্ছে…"
                                    : "ছবি বেছে নিন (একসাথে অনেকগুলো দেওয়া যাবে, আবার একটা একটা করেও দেওয়া যাবে)"}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    multiple
                                    className="hidden"
                                    disabled={uploading === s.id}
                                    onChange={(e) => {
                                      uploadPhotos(u.no, s.id, e.target.files);
                                      e.target.value = "";
                                    }}
                                  />
                                </label>
                              </div>
                              {s.photos.length > 0 && (
                                <div className="mt-3 grid grid-cols-3 gap-2">
                                  {s.photos.map((ph, i) => (
                                    <figure key={ph.id} className="relative overflow-hidden rounded-lg border border-gray-200 bg-white">
                                      <img src={ph.url} alt={ph.caption || ph.fileName} className="aspect-square w-full object-cover" />
                                      <button
                                        onClick={() => deletePhoto(u.no, s.id, ph.id)}
                                        title="ছবিটি মুছুন"
                                        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-xs font-bold text-white hover:bg-red-600"
                                      >
                                        ✕
                                      </button>
                                      <figcaption className="p-1.5">
                                        <span className="block truncate font-mono text-[10px] font-bold text-green-800" title={ph.fileName}>
                                          {ph.fileName}
                                        </span>
                                        <input
                                          className="mt-1 w-full rounded border border-gray-200 px-1.5 py-1 text-xs outline-none focus:border-[#1B5E20]"
                                          value={ph.caption}
                                          placeholder="ক্যাপশন"
                                          onChange={(e) =>
                                            update((e2) =>
                                              mapSection(e2, u.no, s.id, (x) => ({
                                                ...x,
                                                photos: x.photos.map((pp) =>
                                                  pp.id === ph.id ? { ...pp, caption: e.target.value } : pp
                                                ),
                                              }))
                                            )
                                          }
                                        />
                                        <div className="mt-1 flex gap-1 text-[11px]">
                                          <button disabled={i === 0} onClick={() => movePhoto(u.no, s.id, ph.id, -1)}
                                            className="rounded bg-gray-100 px-1.5 py-0.5 font-semibold disabled:opacity-40">↑</button>
                                          <button disabled={i === s.photos.length - 1} onClick={() => movePhoto(u.no, s.id, ph.id, 1)}
                                            className="rounded bg-gray-100 px-1.5 py-0.5 font-semibold disabled:opacity-40">↓</button>
                                        </div>
                                      </figcaption>
                                    </figure>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    <button
                      onClick={() => addSection(u.no)}
                      data-guide={u.no === 1 ? "add-section" : undefined}
                      className="w-full rounded-xl border-2 border-dashed border-[#1B5E20]/50 px-4 py-3 text-sm font-bold text-[#1B5E20] transition hover:border-[#1B5E20] hover:bg-green-50 active:scale-[0.99]"
                    >
                      {secCount === 0 ? "+ একটি কাজ যোগ করুন" : "+ আরেকটি কাজ যোগ করুন"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          <button onClick={() => { setStep(2); guide.jumpGuideToTab(2); }}
            className="btn-primary mt-2 px-6 py-3">
            পরের ধাপ: ডিজাইন →
          </button>
          {submitCTA()}
        </div>
      )}

      {/* STEP 3 — Design */}
      {step === 2 && (
        <div className="rounded-2xl bg-white p-6 shadow-sm" data-guide="step-design">
          <h2 className="font-serif-bn text-xl font-bold text-gray-900">রঙের থিম</h2>
          <p className="mt-1 text-sm text-gray-500">একটি থিম বেছে নিন — পুরো প্রেজেন্টেশনে একই রঙ ব্যবহার হবে।</p>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
            {THEMES.map((t) => (
              <button
                key={t.id}
                onClick={() => update((e2) => ({ ...e2, theme: t.id }))}
                className={`rounded-xl border-2 p-4 text-left ${
                  p.theme === t.id ? "border-[#1B5E20] ring-2 ring-[#1B5E20]/20" : "border-gray-200"
                }`}
              >
                <span className="flex gap-1.5">
                  <span className="h-8 w-8 rounded-full" style={{ background: t.primary }} />
                  <span className="h-8 w-8 rounded-full" style={{ background: t.gold }} />
                  <span className="h-8 w-8 rounded-full border border-gray-200" style={{ background: t.light }} />
                </span>
                <span className="mt-2 block text-sm font-bold text-gray-800">{t.name}</span>
              </button>
            ))}
          </div>
          <h2 className="font-serif-bn mt-8 text-xl font-bold text-gray-900">প্রচ্ছদের নকশা</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {COVER_DESIGNS.map((c) => (
              <button
                key={c.id}
                onClick={() => update((e2) => ({ ...e2, coverDesign: c.id }))}
                className={`rounded-xl border-2 p-4 text-left ${
                  p.coverDesign === c.id ? "border-[#1B5E20] ring-2 ring-[#1B5E20]/20" : "border-gray-200"
                }`}
              >
                <span className="block text-sm font-bold text-gray-800">{c.name}</span>
                <span className="mt-1 block text-xs text-gray-500">{c.hint}</span>
              </button>
            ))}
          </div>
          <button onClick={() => { setStep(3); guide.jumpGuideToTab(3); }}
            className="btn-primary mt-8 px-6 py-3">
            পরের ধাপ: প্রিভিউ →
          </button>
          {submitCTA()}
        </div>
      )}

      {/* STEP 4 — Preview */}
      {step === 3 && (
        <div>
          <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <p className="font-bold text-amber-900">ডেমো — ফাইনাল ফাইল নয়</p>
            <p className="mt-1 text-sm text-amber-800">
              নিচের প্রিভিউ আর ডেমো ফাইল শুধু প্রেজেন্টেশনটি কেমন দেখাবে তার একটি ধারণা। আসল
              প্রফেশনাল ফাইল তৈরি হবে জমা দেওয়ার পর — ছবি ও তথ্য যাচাই করে অ্যাডমিন বানিয়ে
              হোয়াটসঅ্যাপে পাঠিয়ে দেবেন। ডেমো ডাউনলোড আর জমা দিনের বোতাম প্রিভিউর একদম
              নিচে আছে।
            </p>
          </div>
          <SlidePreview p={p} />

          {/* Finish line — the ONLY place the two action buttons live.
              Nothing floats over any step: the user reviews the full preview
              first, and the buttons wait here at the end of the flow. */}
          <div className="mt-6 overflow-hidden rounded-3xl border border-[#1B5E20]/10 bg-white shadow-[0_12px_36px_rgba(18,61,22,0.14)]">
            <div className="h-1.5 bg-gradient-to-r from-[#1B5E20] via-[#C9A227] to-[#1B5E20]" />
            <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
              <div className="min-w-0">
                <h3 className="font-serif-bn text-xl font-bold text-[#123D16]">
                  প্রেজেন্টেশন তৈরি শেষ?
                </h3>
                <p className="mt-1 max-w-md text-sm leading-relaxed text-gray-600">
                  উপরের প্রিভিউ দেখে নিন — সব ঠিক থাকলে জমা দিন। জমা দেওয়ার পর
                  হোয়াটসঅ্যাপে ফাইল সংগ্রহ করতে পারবেন।
                </p>
                <p className="mt-2 text-sm font-semibold text-gray-700">
                  {p.status === "submitted"
                    ? "জমা দেওয়া হয়েছে। কিছু বদলালে আবার জমা দিতে হবে।"
                    : `${filledUnits} / ১৬টি ইউনিটে কাজ আছে • ${sectionCount(p)}টি কাজ • ${photoCount(p)}টি ছবি`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={downloadDemo}
                  disabled={demoBusy}
                  className="btn-secondary px-5 py-3 text-sm"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                    <path d="M12 3v12" />
                    <path d="m6 11 6 6 6-6" />
                    <path d="M4 21h16" />
                  </svg>
                  {demoBusy ? "তৈরি হচ্ছে…" : "ডেমো ডাউনলোড"}
                </button>
                <button
                  onClick={() => setConfirmOpen(true)}
                  disabled={submitting}
                  data-guide="submit"
                  className="btn-primary px-7 py-3 text-base"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  {submitting ? "জমা হচ্ছে…" : p.status === "submitted" ? "আবার জমা দিন" : "জমা দিন"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Submit confirmation dialog — lists what is still missing, in big
          clear text, and asks whether to submit without it. Too empty is
          blocked outright: only the "go back and complete" path. */}
      {confirmOpen && p && (
        <div className="animate-success-fade-in fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <div className="animate-success-pop w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="font-serif-bn text-2xl font-bold text-[#123D16]">
              {submitBlocked ? "এখনো জমা দেওয়া যাবে না" : "জমা দেওয়ার আগে দেখে নিন"}
            </h3>
            {submitBlocked && (
              <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-base font-bold leading-relaxed text-red-800">
                জমা দিতে কমপক্ষে {toBengaliDigits(String(MIN_FILLED_UNITS))}টি ইউনিটে কাজ থাকতে হবে, আর নাম ও
                রোল নম্বর অবশ্যই লাগবে। এখন {toBengaliDigits(String(filledUnits))}টি ইউনিটে কাজ আছে।
              </p>
            )}
            {missingInfo.length > 0 && (
              <div className="mt-4">
                <p className="text-base font-bold text-gray-900">শিক্ষার্থীর তথ্যে বাকি আছে:</p>
                <ul className="mt-2 space-y-1.5">
                  {missingInfo.map((item) => (
                    <li key={item} className="flex items-center gap-2 text-lg font-semibold text-gray-800">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-800">!</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {emptyUnits.length > 0 && (
              <div className="mt-4">
                <p className="text-base font-bold text-gray-900">যে ইউনিটগুলোতে কোনো কাজ নেই:</p>
                <p className="mt-2 rounded-xl bg-[#F7FAF7] px-4 py-3 text-lg font-bold leading-relaxed text-gray-800">
                  ইউনিট {emptyUnits.join(", ")}
                </p>
              </div>
            )}
            {missingInfo.length === 0 && emptyUnits.length === 0 && (
              <p className="mt-4 rounded-xl bg-green-50 px-4 py-3 text-lg font-bold text-green-800">
                সব তথ্য দেওয়া হয়েছে — কোনো কিছু বাদ নেই।
              </p>
            )}
            {!submitBlocked && (
              <p className="mt-5 text-center text-xl font-bold leading-relaxed text-[#123D16]">
                আপনি কি এগুলো বাদে প্রেজেন্টেশন তৈরি করতে চান?
              </p>
            )}
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={goBackAndComplete}
                className="btn-primary w-full py-3 text-base"
              >
                ফিরে গিয়ে শেষ করি
              </button>
              {!submitBlocked && (
                <button
                  onClick={submit}
                  disabled={submitting}
                  className="btn-secondary w-full py-3 text-base"
                >
                  {submitting ? "জমা হচ্ছে…" : missingInfo.length === 0 && emptyUnits.length === 0 ? "হ্যাঁ, জমা দিন" : "হ্যাঁ, এভাবেই জমা দিন"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Duplicate-roll dialog — this roll already has a submission.
          Offer to open and edit the existing one instead. */}
      {duplicateInfo && (
        <div className="animate-success-fade-in fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <div className="animate-success-pop w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="font-serif-bn text-2xl font-bold text-[#123D16]">
              এই রোল নম্বরে ইতিমধ্যে জমা দেওয়া হয়েছে
            </h3>
            <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-base font-semibold leading-relaxed text-amber-900">
              {duplicateInfo.message}
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <Link
                href={`/editor/${duplicateInfo.existingId}`}
                className="btn-primary w-full py-3 text-base"
              >
                আগের জমাটি সম্পাদনা করুন
                {duplicateInfo.existingName ? ` (${duplicateInfo.existingName})` : ""}
              </Link>
              <button
                onClick={() => setDuplicateInfo(null)}
                className="btn-secondary w-full py-3 text-base"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submit success dialog — animated celebration */}
      {submitOpen && (
        <div className="animate-success-fade-in fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <div className="animate-success-pop relative w-full max-w-lg overflow-hidden rounded-2xl bg-white p-6 shadow-xl">
            {/* Gentle floating celebration dots */}
            <span className="animate-float-soft absolute left-8 top-10 h-2.5 w-2.5 rounded-full bg-[#C9A227]" />
            <span className="animate-float-soft absolute right-10 top-16 h-2 w-2 rounded-full bg-[#1B5E20]" style={{ animationDelay: "0.4s" }} />
            <span className="animate-float-soft absolute bottom-24 left-12 h-2 w-2 rounded-full bg-[#1B5E20]" style={{ animationDelay: "0.8s" }} />
            <span className="animate-float-soft absolute bottom-32 right-8 h-2.5 w-2.5 rounded-full bg-[#C9A227]" style={{ animationDelay: "1.2s" }} />
            {/* Animated checkmark */}
            <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
              <span className="absolute inset-0 rounded-full bg-green-100" />
              <svg viewBox="0 0 52 52" className="relative h-20 w-20" aria-hidden="true">
                <circle
                  className="checkmark-circle"
                  cx="26"
                  cy="26"
                  r="24"
                  fill="none"
                  stroke="#1B5E20"
                  strokeWidth="2.5"
                />
                <path
                  className="checkmark-check"
                  fill="none"
                  stroke="#1B5E20"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M14 27l8 8 16-17"
                />
              </svg>
            </div>
            <h3 className="font-serif-bn mt-2 text-center text-2xl font-bold text-green-800">জমা হয়েছে!</h3>
            <p className="mt-2 text-center text-sm text-gray-600">
              আপনার তথ্য সার্ভারে জমা হয়েছে। প্রেজেন্টেশনটি পেতে নিচের ধাপগুলো অনুসরণ করুন।
            </p>
            <ol className="mt-5 space-y-3 text-sm">
              <li className="flex gap-3 rounded-xl bg-green-50 p-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1B5E20] text-sm font-bold text-white">১</span>
                <span>
                  অ্যাডমিনের হোয়াটসঅ্যাপে (<b>01902-078035</b>) মেসেজ পাঠান — নিচের সবুজ বোতামে
                  চাপ দিলে আপনার নাম, রোল ও সেশনসহ মেসেজ তৈরি হয়ে যাবে।
                </span>
              </li>
              <li className="flex gap-3 rounded-xl bg-green-50 p-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1B5E20] text-sm font-bold text-white">২</span>
                <span>
                  ছবি ও তথ্য যাচাই করে, ছবির ক্রম ও সাজানো দেখে প্রফেশনালভাবে প্রেজেন্টেশনটি
                  তৈরি করা হবে।
                </span>
              </li>
              <li className="flex gap-3 rounded-xl bg-green-50 p-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1B5E20] text-sm font-bold text-white">৩</span>
                <span>ফাইনাল ফাইল অ্যাডমিন হোয়াটসঅ্যাপেই পাঠিয়ে দেবেন।</span>
              </li>
            </ol>
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-guide="whatsapp-button"
              className="animate-wa-pulse mt-5 flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3 font-bold text-white shadow hover:brightness-95"
            >
              ✆ হোয়াটসঅ্যাপে যোগাযোগ করুন (01902-078035)
            </a>
            <p className="mt-3 text-center text-xs text-gray-500">
              কেমন দেখাবে তার ধারণা পেতে চাইলে{" "}
              <button onClick={downloadDemo} className="font-bold text-[#1B5E20] underline">
                ডেমো PPTX ডাউনলোড করুন
              </button>{" "}
              — এটা ফাইনাল ফাইল নয়।
            </p>
            <button
              onClick={() => setSubmitOpen(false)}
              className="mt-4 w-full rounded-lg border border-gray-300 py-2.5 font-semibold text-gray-700 hover:bg-gray-50"
            >
              বন্ধ করুন
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

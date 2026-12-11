// Hidden admin panel: only reachable by holding the header logo, then
// entering the admin PIN (server-verified, never shown in the UI).
// Shows every submission (tap for full detail + photos) and the activity
// log (newest first): who opened the app, from where, on what device.

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AppLogo from "@/components/AppLogo";
import { ACTIVITY_LABELS, type ActivityEntry, type ActivityEvent } from "@/lib/activity-types";
import { toBengaliDigits } from "@/lib/types";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

function normalizePin(input: string): string {
  return [...input]
    .map((ch) => {
      const i = BN_DIGITS.indexOf(ch);
      return i >= 0 ? String(i) : ch;
    })
    .join("")
    .replace(/[^0-9]/g, "")
    .slice(0, 6);
}

interface Submission {
  id: string;
  studentName: string;
  roll: string;
  regNo: string;
  session: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  filledUnits: number;
  sections: number;
  photos: number;
  account?: { id: string; name: string } | null;
  units: Array<{
    no: number;
    sections: Array<{
      id: string;
      title: string;
      date: string;
      description: string;
      photos: Array<{ id: string; fileName: string; caption: string; url: string }>;
    }>;
  }>;
  institute: string;
  institutePlace: string;
  office: string;
  year: string;
  area: Record<string, string>;
}

function fmtTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("bn-BD", {
      timeZone: "Asia/Dhaka",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return iso;
  }
}

function eventStyle(event: ActivityEvent): string {
  switch (event) {
    case "admin_pin_failed":
      return "bg-red-100 text-red-800";
    case "admin_open":
      return "bg-purple-100 text-purple-800";
    case "submission_created":
    case "submission_resubmitted":
      return "bg-green-100 text-green-800";
    case "account_created":
      return "bg-blue-100 text-blue-800";
    case "submission_edited":
      return "bg-amber-100 text-amber-800";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

export default function AdminPage() {
  const [status, setStatus] = useState<"checking" | "locked" | "open">("checking");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/admin/overview");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setLoadError(data.error || "তথ্য পড়া যায়নি।");
      return;
    }
    setSubmissions(data.submissions || []);
    setActivity(data.activity || []);
  }, []);

  useEffect(() => {
    fetch("/api/admin/pin")
      .then((r) => r.json())
      .then((d) => {
        if (d.unlocked) {
          setStatus("open");
          loadOverview();
        } else {
          setStatus("locked");
        }
      })
      .catch(() => setStatus("locked"));
  }, [loadOverview]);

  async function submitPin(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const res = await fetch("/api/admin/pin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: normalizePin(pin) }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok && data.unlocked) {
      setStatus("open");
      loadOverview();
    } else {
      setError(data.error || "ভুল পিন। আবার চেষ্টা করুন।");
    }
  }

  const submittedCount = submissions.filter((s) => s.status === "submitted").length;

  if (status === "checking") return null;

  if (status === "locked") {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm sm:p-8">
          <div className="flex justify-center">
            <AppLogo className="h-16 w-16 drop-shadow" />
          </div>
          <h1 className="font-serif-bn mt-3 text-center text-2xl font-bold text-[#123D16]">
            অ্যাডমিন প্যানেল
          </h1>
          <p className="mt-2 text-center text-sm leading-relaxed text-gray-600">
            অ্যাডমিন প্যানেল খুলতে ৬ সংখ্যার পিন লিখুন।
          </p>
          <form onSubmit={submitPin} className="mt-6">
            <label className="mb-1 block text-center text-sm font-semibold text-gray-700">
              অ্যাডমিন পিন
            </label>
            <input
              value={pin}
              onChange={(e) => {
                setPin(normalizePin(e.target.value));
                setError("");
              }}
              placeholder="••••••"
              inputMode="numeric"
              autoComplete="one-time-code"
              className="w-full rounded-xl border-2 border-gray-300 px-4 py-3 text-center text-2xl font-bold tracking-[0.5em] text-gray-900 outline-none focus:border-[#1B5E20] focus:ring-2 focus:ring-[#1B5E20]/20"
            />
            {error && (
              <p className="mt-3 rounded-lg bg-red-50 px-4 py-2.5 text-center text-sm font-semibold text-red-700">
                {error}
              </p>
            )}
            <button type="submit" disabled={busy} className="btn-primary mt-4 w-full py-3">
              {busy ? "যাচাই হচ্ছে…" : "প্যানেল খুলুন"}
            </button>
          </form>
          <p className="mt-4 text-center">
            <Link href="/" className="text-sm font-semibold text-[#1B5E20] underline">
              ← মূল পাতায় ফিরুন
            </Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <AppLogo className="h-12 w-12 drop-shadow" />
        <div className="min-w-0">
          <h1 className="font-serif-bn text-2xl font-bold text-[#123D16]">অ্যাডমিন প্যানেল</h1>
          <p className="text-sm text-gray-500">জমা দেওয়া ফাইল ও কার্যকলাপের লগ</p>
        </div>
        <Link href="/" className="btn-secondary ml-auto px-4 py-2 text-sm">
          ← মূল পাতা
        </Link>
      </div>

      {loadError && (
        <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</p>
      )}

      <div className="mt-6 grid grid-cols-3 gap-3">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-2xl font-bold text-[#123D16]">{toBengaliDigits(String(submissions.length))}</p>
          <p className="text-sm text-gray-500">মোট প্রেজেন্টেশন</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-2xl font-bold text-green-700">{toBengaliDigits(String(submittedCount))}</p>
          <p className="text-sm text-gray-500">জমা হয়েছে</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-2xl font-bold text-amber-700">{toBengaliDigits(String(submissions.length - submittedCount))}</p>
          <p className="text-sm text-gray-500">খসড়া</p>
        </div>
      </div>

      <h2 className="font-serif-bn mb-3 mt-8 text-xl font-bold text-gray-900">জমা দেওয়া প্রেজেন্টেশন</h2>
      {submissions.length === 0 && (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-8 text-center text-sm text-gray-500">
          এখনো কোনো প্রেজেন্টেশন নেই।
        </div>
      )}
      <div className="space-y-3">
        {submissions.map((s) => (
          <div key={s.id} className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <button
              onClick={() => setSelectedId(selectedId === s.id ? null : s.id)}
              className="flex w-full flex-wrap items-center gap-3 px-5 py-4 text-left hover:bg-gray-50"
            >
              <div className="min-w-0 flex-1">
                <p className="font-serif-bn truncate text-lg font-bold text-gray-900">
                  {s.studentName || "নাম লেখা হয়নি"}
                </p>
                <p className="mt-0.5 text-sm text-gray-500">
                  রোল: {s.roll || "—"} • সেশন: {s.session || "—"} • জমা দিয়েছেন: {s.account?.name || "—"}
                </p>
                <p className="mt-0.5 text-sm text-gray-500">
                  {s.filledUnits} / ১৬টি ইউনিট • {s.sections}টি কাজ • {s.photos}টি ছবি • {fmtTime(s.updatedAt)}
                </p>
              </div>
              {s.status === "submitted" ? (
                <span className="shrink-0 rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800">
                  জমা হয়েছে
                </span>
              ) : (
                <span className="shrink-0 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                  খসড়া
                </span>
              )}
              <span className="shrink-0 text-lg text-gray-400">{selectedId === s.id ? "▴" : "▾"}</span>
            </button>
            {selectedId === s.id && (
              <div className="border-t border-gray-100 px-5 py-4">
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                  <p><b>নাম:</b> {s.studentName || "—"}</p>
                  <p><b>রোল:</b> {s.roll || "—"}</p>
                  <p><b>রেজিস্ট্রেশন:</b> {s.regNo || "—"}</p>
                  <p><b>সেশন:</b> {s.session || "—"}</p>
                  <p><b>প্রতিষ্ঠান:</b> {s.institute} {s.institutePlace ? `, ${s.institutePlace}` : ""}</p>
                  <p><b>অফিস:</b> {s.office || "—"}</p>
                  <p><b>তৈরি:</b> {fmtTime(s.createdAt)}</p>
                  <p><b>সর্বশেষ আপডেট:</b> {fmtTime(s.updatedAt)}</p>
                </div>
                <div className="mt-4 space-y-4">
                  {s.units
                    .filter((u) => u.sections.length > 0)
                    .map((u) => (
                      <div key={u.no}>
                        <p className="font-bold text-[#123D16]">ইউনিট {toBengaliDigits(String(u.no))}</p>
                        {u.sections.map((sec) => (
                          <div key={sec.id} className="mt-2 rounded-xl bg-[#F7FAF7] p-3">
                            <p className="font-bold text-gray-900">
                              {sec.title || "শিরোনাম নেই"}
                              {sec.date ? <span className="ml-2 text-sm font-normal text-gray-500">{sec.date}</span> : null}
                            </p>
                            {sec.description && (
                              <p className="mt-1 text-sm leading-relaxed text-gray-600">{sec.description}</p>
                            )}
                            {sec.photos.length > 0 && (
                              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                                {sec.photos.map((ph) => (
                                  <figure key={ph.id}>
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={ph.url}
                                      alt={ph.caption || ph.fileName}
                                      className="aspect-[4/3] w-full rounded-lg object-cover"
                                    />
                                    <figcaption className="mt-1 truncate text-xs text-gray-500">
                                      {ph.caption || ph.fileName}
                                    </figcaption>
                                  </figure>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                </div>
                <p className="mt-4">
                  <Link href={`/editor/${s.id}`} className="text-sm font-bold text-[#1B5E20] underline">
                    এডিটরে খুলুন →
                  </Link>
                </p>
              </div>
            )}
          </div>
        ))}
      </div>

      <h2 className="font-serif-bn mb-3 mt-10 text-xl font-bold text-gray-900">
        কার্যকলাপের লগ <span className="text-sm font-normal text-gray-500">(নতুন আগে)</span>
      </h2>
      {activity.length === 0 && (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-8 text-center text-sm text-gray-500">
          এখনো কোনো কার্যকলাপ লগ হয়নি।
        </div>
      )}
      <div className="space-y-2">
        {activity.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
            <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${eventStyle(a.event)}`}>
              {ACTIVITY_LABELS[a.event] || a.event}
            </span>
            <span className="min-w-0 flex-1 text-sm text-gray-800">
              {a.name ? <b>{a.name}</b> : "অচেনা"}
              {a.roll ? <span className="text-gray-500"> (রোল: {a.roll})</span> : null}
              <span className="text-gray-500">
                {" "}• {a.device.type === "mobile" ? "মোবাইল" : a.device.type === "tablet" ? "ট্যাবলেট" : "ডেস্কটপ"}
                {" "}• {a.device.os} • {a.device.browser}
                {a.ip ? ` • IP: ${a.ip}` : ""}
              </span>
            </span>
            <span className="shrink-0 text-xs text-gray-500">{fmtTime(a.ts)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

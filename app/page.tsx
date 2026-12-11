"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AppLogo from "@/components/AppLogo";
import type { Presentation } from "@/lib/types";
import { filledUnitCount, photoCount, sectionCount } from "@/lib/types";
import { useGuide } from "@/components/GuideProvider";
import { HOME_GUIDE_STEPS, HOME_GUIDE_STEPS_AFTER_ACCOUNT } from "@/lib/guide";

interface Me {
  id: string;
  name: string;
}

type SubmittedItem = {
  id: string;
  studentName: string;
  roll: string;
  session: string;
  status: string;
  updatedAt: string;
  filledUnits: number;
  sections: number;
  photos: number;
  account?: { name: string } | null;
};

export default function Home() {
  const [me, setMe] = useState<Me | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [mine, setMine] = useState<Presentation[]>([]);
  const [submitted, setSubmitted] = useState<SubmittedItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const guide = useGuide();

  // The header mic button starts this page's guide when none is running.
  useEffect(() => {
    guide.registerDefault(HOME_GUIDE_STEPS);
  }, [guide]);

  // Account: just the name — no number of any kind.
  const [name, setName] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");

  // Activity: log each app open once per browser session (server-side,
  // with device/browser info — the admin's activity log). Fire-and-forget.
  useEffect(() => {
    try {
      if (sessionStorage.getItem("ipm_app_open_logged")) return;
      sessionStorage.setItem("ipm_app_open_logged", "1");
    } catch {
      return;
    }
    fetch("/api/activity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "app_open" }),
    }).catch(() => {});
  }, []);

  const loadLists = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/presentations");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "তালিকা পড়া যায়নি।");
      setMine(data.mine || []);
      setSubmitted(data.submitted || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "তালিকা পড়া যায়নি।");
    }
    setLoading(false);
  }, []);

  const loadMe = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me");
      const data = await res.json();
      const account = data.account || null;
      setMe(account);
      if (account) await loadLists();
    } catch {
      setMe(null);
    }
    setAuthLoading(false);
  }, [loadLists]);

  useEffect(() => {
    loadMe();
    const onChange = () => loadMe();
    window.addEventListener("auth-changed", onChange);
    return () => window.removeEventListener("auth-changed", onChange);
  }, [loadMe]);

  async function submitAuth() {
    setAuthError("");
    if (!name.trim()) {
      setAuthError("আপনার নাম লিখুন।");
      return;
    }
    setAuthBusy(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "হয়নি।");
      window.dispatchEvent(new Event("auth-changed"));
      await loadMe();
      // A brand-new account: the guide auto-plays from the beginning —
      // welcome (Salam + Bismillah) then straight to "new presentation".
      // The account step is skipped: the account already exists, its form
      // is gone. A returning name just continues — no guide restart.
      if (data.existed === false) guide.startGuide(HOME_GUIDE_STEPS_AFTER_ACCOUNT);
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : "হয়নি।");
    }
    setAuthBusy(false);
  }

  async function createNew() {
    setCreating(true);
    const res = await fetch("/api/presentations", { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "তৈরি করা যায়নি।");
      setCreating(false);
      return;
    }
    window.location.href = `/editor/${data.presentation.id}`;
  }

  async function remove(id: string, label: string) {
    if (!confirm(`"${label}" মুছে ফেলবেন?`)) return;
    await fetch(`/api/presentations/${id}`, { method: "DELETE" });
    loadLists();
  }

  if (authLoading) return <p className="text-gray-500">লোড হচ্ছে…</p>;

  // ---- No account yet: enter your name ----
  if (!me) {
    return (
      <div>
        <div className="mx-auto max-w-xl rounded-2xl bg-white p-6 shadow-sm sm:p-8" data-guide="auth-form">
          <div className="flex justify-center">
            <AppLogo className="h-16 w-16 drop-shadow" />
          </div>
          <h1 className="font-serif-bn mt-3 text-center text-2xl font-bold text-[#123D16]">
            ইন্টারনি প্রেজেন্টেশন মেকার
          </h1>
          <p className="mt-2 text-center text-sm leading-relaxed text-gray-600">
            মাঠ সংযুক্তি প্রশিক্ষণের প্রেজেন্টেশন তৈরি করতে প্রথমে আপনার নাম লিখুন —
            শুধু নাম দিলেই হবে।
          </p>
          <form
            className="mt-6 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              submitAuth();
            }}
          >
            <div>
              <label className="mb-1 block text-sm font-semibold text-gray-700">আপনার নাম *</label>
              <input
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-[#1B5E20] focus:ring-2 focus:ring-[#1B5E20]/20"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="যেমন: আবিদ হোসেন দুলোক"
              />
              <p className="mt-1 text-xs text-gray-500">
                আপনার কাজ আপনার নামেই জমা থাকবে। আগে অ্যাকাউন্ট থাকলে একই নামে আপনার
                আগের কাজ ফিরে পাবেন।
              </p>
            </div>
            {authError && (
              <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{authError}</p>
            )}
            <button
              type="submit"
              disabled={authBusy}
              className="btn-primary w-full py-3"
            >
              {authBusy ? "অপেক্ষা করুন…" : "অ্যাকাউন্ট তৈরি করুন"}
            </button>
          </form>
          <button
            onClick={() => guide.startGuide(HOME_GUIDE_STEPS)}
            className="btn-ghost mt-4 w-full py-2.5 text-sm"
          >
            🔊 গাইড শুনুন — অ্যাপটি কীভাবে ব্যবহার করবেন
          </button>
        </div>
      </div>
    );
  }

  // ---- Account exists ----
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif-bn text-2xl font-bold text-[#123D16]">আমার প্রেজেন্টেশনগুলো</h1>
          <p className="mt-1 text-sm text-gray-600">
            শিক্ষার্থীর তথ্য ও ইউনিটের ছবি জমা দিন। জমা দেওয়ার পর অ্যাডমিন প্রফেশনালভাবে তৈরি করে
            হোয়াটসঅ্যাপে পাঠিয়ে দেবেন।
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => guide.startGuide(HOME_GUIDE_STEPS_AFTER_ACCOUNT)}
            className="btn-ghost px-4 py-2.5 text-sm"
          >
            🔊 গাইড শুনুন
          </button>
          <button
            onClick={createNew}
            disabled={creating}
            data-guide="new-presentation"
            className="btn-primary px-5 py-2.5"
          >
            {creating ? "তৈরি হচ্ছে…" : "+ নতুন প্রেজেন্টেশন"}
          </button>
        </div>
      </div>

      {error && <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {loading && <p className="text-gray-500">লোড হচ্ছে…</p>}

      {!loading && mine.length === 0 && (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-10 text-center">
          <p className="font-serif-bn text-xl font-bold text-gray-700">এখনো কোনো প্রেজেন্টেশন নেই</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-gray-500">
            উপরের “নতুন প্রেজেন্টেশন” বোতামে চাপ দিয়ে প্রথম শিক্ষার্থীর তথ্য লিখে শুরু করুন।
          </p>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {mine.map((p) => (
          <div key={p.id} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-serif-bn truncate text-lg font-bold text-gray-900">
                  {p.studentName || "নাম লেখা হয়নি"}
                </p>
                <p className="mt-0.5 text-sm text-gray-500">
                  রোল: {p.roll || "—"} • সেশন: {p.session || "—"}
                </p>
              </div>
              {p.status === "submitted" ? (
                <span className="shrink-0 rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800">
                  জমা হয়েছে
                </span>
              ) : (
                <span className="shrink-0 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                  খসড়া
                </span>
              )}
            </div>
            <p className="mt-3 text-sm text-gray-600">
              {filledUnitCount(p)} / ১৬টি ইউনিট • {sectionCount(p)}টি কাজ • {photoCount(p)}টি ছবি
            </p>
            <div className="mt-4 flex gap-2">
              <Link
                href={`/editor/${p.id}`}
                className="btn-primary px-4 py-2 text-sm"
              >
                খুলুন
              </Link>
              <button
                onClick={() => remove(p.id, p.studentName)}
                className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
              >
                মুছুন
              </button>
            </div>
          </div>
        ))}
      </div>

      <h2 className="font-serif-bn mb-3 mt-8 text-lg font-bold text-gray-900">
        জমা দেওয়া প্রেজেন্টেশন (সবার)
      </h2>
      <p className="mb-3 text-sm text-gray-500">
        যারা জমা দিয়েছে, তাদের তালিকা — নাম ও রোল নম্বর দিয়ে প্রতিটা ফাইল চেনা যায়।
      </p>
      {!loading && submitted.length === 0 && (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-8 text-center text-sm text-gray-500">
          এখনো কেউ জমা দেয়নি।
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {submitted.map((p) => (
          <div key={p.id} className="rounded-2xl border border-green-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-serif-bn truncate text-lg font-bold text-gray-900">
                  {p.studentName || "নাম লেখা হয়নি"}
                </p>
                <p className="mt-0.5 text-sm text-gray-500">
                  জমা দিয়েছেন: {p.account?.name || "—"}
                </p>
                <p className="mt-0.5 text-sm text-gray-500">
                  রোল: {p.roll || "—"} • সেশন: {p.session || "—"}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800">
                জমা হয়েছে
              </span>
            </div>
            <p className="mt-3 text-sm text-gray-600">
              {p.filledUnits} / ১৬টি ইউনিট • {p.sections}টি কাজ • {p.photos}টি ছবি
            </p>
          </div>
        ))}
      </div>

    </div>
  );
}

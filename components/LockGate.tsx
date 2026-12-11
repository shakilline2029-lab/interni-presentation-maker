// Access lock — the app opens only after the shared 6-digit code is
// entered. The code itself lives ONLY on the server (lib/lock-server.ts)
// and is verified by POST /api/lock, which sets an httpOnly cookie; the
// browser never sees the code, and no sessionStorage flag can open the
// app. Nothing of the app renders before unlocking: the lock screen is
// the first paint.

"use client";

import { useEffect, useState, type ReactNode } from "react";
import AppLogo from "@/components/AppLogo";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Bengali digits -> English digits, so ১১১৩৩৩ also opens the app. */
function normalizeCode(input: string): string {
  return [...input]
    .map((ch) => {
      const i = BN_DIGITS.indexOf(ch);
      return i >= 0 ? String(i) : ch;
    })
    .join("")
    .replace(/[^0-9]/g, "")
    .slice(0, 6);
}

export default function LockGate({ children }: { children: ReactNode }) {
  const [unlocked, setUnlocked] = useState(false);
  const [checked, setChecked] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Already unlocked (the server cookie survives visits for 30 days)?
  useEffect(() => {
    fetch("/api/lock")
      .then((r) => r.json())
      .then((d) => {
        if (d.unlocked) setUnlocked(true);
      })
      .catch(() => {})
      .finally(() => setChecked(true));
  }, []);

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const res = await fetch("/api/lock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: normalizeCode(code) }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok && data.unlocked) {
      setUnlocked(true);
    } else {
      setError(data.error || "ভুল কোড। সঠিক ৬ সংখ্যার কোড লিখুন।");
    }
  }

  if (unlocked) return <>{children}</>;
  if (!checked) return null;

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm sm:p-8">
        <div className="flex justify-center">
          <AppLogo className="h-16 w-16 drop-shadow" />
        </div>
        <h1 className="font-serif-bn mt-3 text-center text-2xl font-bold text-[#123D16]">
          ইন্টারনি প্রেজেন্টেশন মেকার
        </h1>
        <p className="mt-2 text-center text-sm leading-relaxed text-gray-600">
          অ্যাপটি খুলতে ৬ সংখ্যার কোড লিখুন।
        </p>
        <form
          onSubmit={submit}
          className="mt-6"
          data-guide="lock-screen"
        >
          <label className="mb-1 block text-center text-sm font-semibold text-gray-700">
            ৬ সংখ্যার কোড
          </label>
          <input
            value={code}
            onChange={(e) => {
              setCode(normalizeCode(e.target.value));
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
          <button
            type="submit"
            disabled={busy}
            className="btn-primary mt-4 w-full py-3"
          >
            {busy ? "যাচাই হচ্ছে…" : "অ্যাপটি খুলুন"}
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-gray-500">
          কোডটি জানতে অ্যাডমিনের সাথে যোগাযোগ করুন।
        </p>
      </div>
    </div>
  );
}

// App header: the coded app logo + title, a small logout button (no
// account profile is shown), and the one small boxed mic button (top-right
// corner) that controls the audio guide: the guide auto-plays by default;
// tapping the mic mutes it (mic with a slash), tapping again unmutes and
// resumes. No other guide UI exists. The government / DAE logos are NOT
// used here — they belong to the presentation itself, not the app brand.

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AppLogo from "@/components/AppLogo";
import { useGuide } from "@/components/GuideProvider";

interface Me {
  id: string;
  name: string;
}

/**
 * Boxed mic: the microphone glyph sits inside a small rounded-square box
 * (not a bare glyph). The guide auto-plays by default; tapping the box
 * mutes it (mic with a slash), tapping again unmutes and resumes.
 */
function MicIcon({ muted }: { muted: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden="true"
    >
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0" />
      <path d="M12 19v3" />
      {muted && <line x1="3" y1="3" x2="21" y2="21" />}
    </svg>
  );
}

export default function Header() {
  const [me, setMe] = useState<Me | null>(null);
  const { muted, guideActive, playing, toggleMic } = useGuide();
  const router = useRouter();

  // Hidden admin entry — TWO triggers, either opens the admin lock screen:
  // (1) PRIMARY: triple-click / triple-tap on the logo — 3 quick taps
  // within 1 second. Taps are detected on pointer-up (quick, small move),
  // so no hold timing and no drag are needed; this is the reliable one
  // on mobile touch. (2) FALLBACK: press and hold the logo ~2.5s.
  // A slight pull-down while holding is tolerated (only a move of more
  // than ~30px cancels); the gold ring shows the hold progress. A quick
  // tap does nothing on its own. The two cannot conflict: every pointer-up
  // cancels the hold timer, so a triple-tap never holds long enough to
  // fire the long-press, and a long hold never counts as taps.
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdStart = useRef<{ x: number; y: number } | null>(null);
  const holdDownAt = useRef<number>(0);
  const tapTimes = useRef<number[]>([]);

  const cancelHold = useCallback(() => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    holdStart.current = null;
    setHolding(false);
  }, []);

  useEffect(() => cancelHold, [cancelHold]);

  function onLogoPointerDown(e: React.PointerEvent) {
    holdStart.current = { x: e.clientX, y: e.clientY };
    holdDownAt.current = Date.now();
    setHolding(true);
    holdTimer.current = setTimeout(() => {
      cancelHold();
      router.push("/admin");
    }, 2500);
  }

  function onLogoPointerMove(e: React.PointerEvent) {
    if (!holdStart.current) return;
    const dx = e.clientX - holdStart.current.x;
    const dy = e.clientY - holdStart.current.y;
    if (Math.hypot(dx, dy) > 30) cancelHold();
  }

  function onLogoPointerUp(e: React.PointerEvent) {
    // Count a quick, near-stationary press as one tap; three taps inside
    // a 1-second window open the admin lock screen.
    const start = holdStart.current;
    if (start) {
      const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      const heldMs = Date.now() - holdDownAt.current;
      if (moved <= 15 && heldMs < 600) {
        const now = Date.now();
        tapTimes.current = [
          ...tapTimes.current.filter((t) => now - t <= 1000),
          now,
        ];
        if (tapTimes.current.length >= 3) {
          tapTimes.current = [];
          cancelHold();
          router.push("/admin");
          return;
        }
      }
    }
    cancelHold();
  }

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me");
      const data = await res.json();
      setMe(data.account || null);
    } catch {
      setMe(null);
    }
  }, []);

  useEffect(() => {
    load();
    const onChange = () => load();
    window.addEventListener("auth-changed", onChange);
    return () => window.removeEventListener("auth-changed", onChange);
  }, [load]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.dispatchEvent(new Event("auth-changed"));
    window.location.href = "/";
  }

  return (
    <header className="bg-gradient-to-r from-[#123D16] via-[#1B5E20] to-[#14532D] text-white shadow-md">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <span
          className="relative flex h-11 w-11 shrink-0 select-none"
          style={{ touchAction: "none" }}
          onPointerDown={onLogoPointerDown}
          onPointerMove={onLogoPointerMove}
          onPointerUp={onLogoPointerUp}
          onPointerCancel={cancelHold}
          onPointerLeave={cancelHold}
          onContextMenu={(e) => e.preventDefault()}
          role="button"
          aria-label="অ্যাপের লোগো"
        >
          <AppLogo className="h-11 w-11 drop-shadow" />
          {holding && (
            <svg
              viewBox="0 0 56 56"
              className="pointer-events-none absolute -inset-[5px] h-[54px] w-[54px] -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="28" cy="28" r="26" fill="none"
                stroke="#C9A227" strokeWidth="3" strokeLinecap="round"
                pathLength={100} strokeDasharray={100}
                className="hold-ring"
              />
            </svg>
          )}
        </span>
        <Link href="/" className="min-w-0">
          <p className="font-serif-bn truncate text-lg font-bold leading-tight">
            ইন্টারনি প্রেজেন্টেশন মেকার
          </p>
          <p className="truncate text-xs text-green-100">
            মাঠ সংযুক্তি প্রশিক্ষণ • কৃষি প্রশিক্ষণ ইনস্টিটিউট, দৌলতপুর, খুলনা
          </p>
        </Link>
        <span className="ml-auto" />
        {me && (
          <button
            onClick={logout}
            className="shrink-0 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold hover:bg-white/25"
          >
            লগআউট
          </button>
        )}
        <button
          onClick={toggleMic}
          aria-label={muted ? "গাইডের শব্দ চালু করুন" : "গাইডের শব্দ বন্ধ করুন"}
          title={muted ? "গাইডের শব্দ চালু করুন" : "গাইডের শব্দ বন্ধ করুন"}
          className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 transition ${
            muted
              ? "border-white/25 bg-white/10 text-white/60 hover:bg-white/20"
              : guideActive && playing
                ? "border-[#C9A227] bg-[#C9A227] text-[#123D16]"
                : "border-white/40 bg-white/15 text-white hover:bg-white/25"
          }`}
        >
          {guideActive && playing && !muted && (
            <span className="absolute inset-0 animate-ping rounded-xl bg-[#C9A227]/40" aria-hidden="true" />
          )}
          <span className="relative">
            <MicIcon muted={muted} />
          </span>
        </button>
      </div>
      <div className="h-1 bg-[#C9A227]" />
    </header>
  );
}

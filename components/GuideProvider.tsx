// Guided audio tour — no separate player bar, no panel, no progress strip.
// The ONLY guide UI is one small boxed mic button in the header (top corner):
// the guide auto-plays by default; tapping the mic mutes it (mic with a
// slash), tapping again unmutes and resumes the same step. The current
// step's words appear only as a tiny transient caption next to the element
// the step talks about, and that element is highlighted. When the guide is
// muted the audio pauses and the highlight + caption hide; unmuting resumes
// the same step. If a clip cannot play, the browser's Bengali voice reads
// the step instead; if the browser blocks autoplay, the guide starts on the
// user's first tap/keypress. A one-off clip (after-submit) can be played
// after a successful submit, respecting the mute state.
//
// Navigation rules (these are what keep the guide from fighting the user):
// - A step marked `waitForUser` PAUSES when its clip ends — the guide does
//   not auto-advance past it. The user moves the guide on by acting:
//   a "পরের ধাপ" button, the + button, or a tab (see `jumpGuideToTab` /
//   `advanceGuide`).
// - `jumpGuideToTab(tab)` re-points the guide at the first step of the tab
//   the user just opened — but only when the guide was on a DIFFERENT tab,
//   so it never yanks the user back while they work inside one tab.
// - If the clip AND the Bengali-voice fallback both fail, the guide stays
//   on the step (caption still visible) instead of racing through the list
//   and switching tabs.
// - When a page registers its guide, a guide still running from ANOTHER
//   page is stopped, so editor narration never plays on the home page.
// - When the guide finishes, it clears itself, so tapping the mic can
//   start it again from the beginning.
// - The saved mute choice is never reset by starting a guide.

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { GuideStep } from "@/lib/guide";
import { AFTER_SUBMIT_STEP } from "@/lib/guide";

interface GuideContextValue {
  muted: boolean;
  guideActive: boolean;
  playing: boolean;
  /** The step the guide is on right now (null when no guide is running). */
  currentStep: GuideStep | null;
  toggleMic: () => void;
  startGuide: (steps: GuideStep[], onStepActivate?: (step: GuideStep) => void) => void;
  closeGuide: () => void;
  stopGuide: () => void;
  /** Move the guide one step forward (used after the user presses +). */
  advanceGuide: () => void;
  /** Re-point the guide at the first step of the tab the user just opened. */
  jumpGuideToTab: (tab: number) => void;
  playAfterSubmit: () => void;
  registerDefault: (steps: GuideStep[], onStepActivate?: (step: GuideStep) => void) => void;
}

const GuideContext = createContext<GuideContextValue | null>(null);

export function useGuide(): GuideContextValue {
  const ctx = useContext(GuideContext);
  if (!ctx) throw new Error("useGuide must be used inside GuideProvider");
  return ctx;
}

const MUTE_KEY = "guide:muted";
const DISMISSED_KEY = "guide:dismissed";

/** The editor tab a step belongs to: its own gotoStep, else the previous step's tab. */
function tabOfStep(list: GuideStep[], i: number): number | undefined {
  for (let j = i; j >= 0; j--) {
    if (list[j].gotoStep !== undefined) return list[j].gotoStep;
  }
  return undefined;
}

export default function GuideProvider({ children }: { children: ReactNode }) {
  const [steps, setSteps] = useState<GuideStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [oneOff, setOneOff] = useState<GuideStep | null>(null);
  const [caption, setCaption] = useState<{ top: number; left: number; width: number } | null>(null);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [playNonce, setPlayNonce] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const indexRef = useRef(0);
  const stepsRef = useRef<GuideStep[] | null>(null);
  const onStepActivateRef = useRef<((step: GuideStep) => void) | undefined>(undefined);
  const defaultRef = useRef<{ steps: GuideStep[]; onStepActivate?: (s: GuideStep) => void } | null>(null);
  const mutedRef = useRef(false);

  const step = oneOff ?? (steps ? steps[index] : null);
  const guideActive = steps !== null;

  // Restore the saved mute choice.
  useEffect(() => {
    try {
      const m = localStorage.getItem(MUTE_KEY) === "1";
      setMuted(m);
      mutedRef.current = m;
    } catch {
      // ignore
    }
  }, []);

  const clearHighlight = useCallback(() => {
    document.querySelectorAll(".guide-highlight").forEach((el) => {
      el.classList.remove("guide-highlight");
    });
    setCaption(null);
  }, []);

  const positionCaption = useCallback((selector?: string) => {
    if (!selector) {
      setCaption(null);
      return;
    }
    const el = document.querySelector(selector);
    if (!el) {
      setCaption(null);
      return;
    }
    const r = el.getBoundingClientRect();
    const width = Math.min(300, window.innerWidth - 16);
    const height = 132;
    let top = r.bottom + 10;
    if (top + height > window.innerHeight) top = Math.max(8, r.top - height - 10);
    const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
    setCaption({ top, left, width });
  }, []);

  const highlightStep = useCallback(
    (s: GuideStep) => {
      clearHighlight();
      if (!s.target) return;
      const el = document.querySelector(s.target);
      if (!el) return;
      el.classList.add("guide-highlight");
      try {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch {
        // ignore
      }
      positionCaption(s.target);
    },
    [clearHighlight, positionCaption]
  );

  // Keep the caption glued to its element while the page scrolls/resizes.
  useEffect(() => {
    if (!caption) return;
    const onMove = () => {
      const s = oneOff ?? stepsRef.current?.[indexRef.current];
      if (s) positionCaption(s.target);
    };
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [caption, oneOff, positionCaption]);

  const stopAudio = useCallback(() => {
    audioRef.current?.pause();
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }, []);

  /** Clear the running guide entirely (no "dismissed" mark — used when the user navigates to another page). */
  const stopGuide = useCallback(() => {
    stopAudio();
    clearHighlight();
    setPlaying(false);
    setSteps(null);
    stepsRef.current = null;
    setOneOff(null);
  }, [stopAudio, clearHighlight]);

  const advance = useCallback(() => {
    const list = stepsRef.current;
    if (!list) return;
    if (indexRef.current < list.length - 1) {
      const n = indexRef.current + 1;
      indexRef.current = n;
      setIndex(n);
      setPlaying(true);
    } else {
      // Guide finished — clear it so the mic can start it again from the top.
      setPlaying(false);
      clearHighlight();
      setSteps(null);
      stepsRef.current = null;
    }
  }, [clearHighlight]);

  /** What happens when a step's narration ends. A `waitForUser` step stays put. */
  const handleStepEnd = useCallback(() => {
    if (oneOff) {
      setOneOff(null);
      setPlaying(false);
      return;
    }
    const cur = stepsRef.current?.[indexRef.current];
    if (cur?.waitForUser) return; // stay here until the user acts
    advance();
  }, [oneOff, advance]);

  /** Both the clip and the voice fallback failed: stay on the step (the caption stays visible) instead of racing on. */
  const stayOnStep = useCallback(() => {
    // Intentionally empty — keep `playing` true so the caption stays up;
    // the user reads the step and moves on with the buttons/tabs.
  }, []);

  const speakFallback = useCallback(
    (s: GuideStep, onEnd: () => void, onError?: () => void) => {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(s.text);
        u.lang = "bn-BD";
        u.onend = onEnd;
        u.onerror = onError ?? onEnd;
        window.speechSynthesis.speak(u);
      } catch {
        (onError ?? onEnd)();
      }
    },
    []
  );

  // Tell the page which step is active (switch tab / open unit) + highlight.
  useEffect(() => {
    if (oneOff) return;
    const s = steps?.[index];
    if (!s) return;
    indexRef.current = index;
    onStepActivateRef.current?.(s);
    const t = window.setTimeout(() => highlightStep(s), 350);
    return () => {
      window.clearTimeout(t);
      clearHighlight();
    };
  }, [index, steps, oneOff, highlightStep, clearHighlight]);

  // Play the current clip whenever the step, play state or mute changes.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !step) return;
    if (!playing || muted) {
      audio.pause();
      return;
    }
    // Stop any Bengali-voice fallback still speaking from the previous step.
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
    audio.src = step.audio;
    const play = audio.play();
    if (play) {
      play.catch((err: unknown) => {
        if (err && typeof err === "object" && "name" in err && err.name === "NotAllowedError") {
          // Browser blocked autoplay — start on the user's first tap/keypress.
          setNeedsGesture(true);
        } else {
          speakFallback(step, handleStepEnd, stayOnStep);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, playing, muted, playNonce, handleStepEnd, stayOnStep, speakFallback]);

  // Autoplay was blocked: retry on the first user gesture.
  useEffect(() => {
    if (!needsGesture) return;
    const unlock = () => {
      setNeedsGesture(false);
      setPlayNonce((n) => n + 1);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [needsGesture]);

  // Stop everything on unmount.
  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
      document.querySelectorAll(".guide-highlight").forEach((el) => {
        el.classList.remove("guide-highlight");
      });
    };
  }, []);

  const startGuide = useCallback(
    (nextSteps: GuideStep[], onStepActivate?: (s: GuideStep) => void) => {
      stopAudio();
      clearHighlight();
      try {
        sessionStorage.removeItem(DISMISSED_KEY);
      } catch {
        // ignore
      }
      stepsRef.current = nextSteps;
      onStepActivateRef.current = onStepActivate;
      setOneOff(null);
      setIndex(0);
      indexRef.current = 0;
      setSteps(nextSteps);
      // The saved mute choice is NOT reset here: a user who muted the guide
      // stays muted until they tap the mic again.
      setPlaying(true);
      setPlayNonce((n) => n + 1);
    },
    [stopAudio, clearHighlight]
  );

  const closeGuide = useCallback(() => {
    stopAudio();
    clearHighlight();
    setPlaying(false);
    setSteps(null);
    stepsRef.current = null;
    setOneOff(null);
    try {
      sessionStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // ignore
    }
  }, [stopAudio, clearHighlight]);

  /** Move the guide one step forward, even from a `waitForUser` step. */
  const advanceGuide = useCallback(() => {
    if (oneOff) return;
    advance();
  }, [oneOff, advance]);

  /**
   * The user opened a tab by hand: re-point the guide at the first step of
   * that tab — but only if the guide was on a different tab, so it never
   * yanks the user back while they work inside one tab. No-op when no guide
   * is running or the list has no step for the tab (home page).
   */
  const jumpGuideToTab = useCallback(
    (tab: number) => {
      const list = stepsRef.current;
      if (!list) return;
      if (tabOfStep(list, indexRef.current) === tab) return;
      const targetIdx = list.findIndex((_, i) => tabOfStep(list, i) === tab);
      if (targetIdx < 0) return;
      stopAudio();
      indexRef.current = targetIdx;
      setIndex(targetIdx);
      setPlaying(true);
      setPlayNonce((n) => n + 1);
    },
    [stopAudio]
  );

  const toggleMic = useCallback(() => {
    // No guide running: tapping the mic starts the page's guide, unmuted.
    if (!stepsRef.current && !oneOff) {
      const d = defaultRef.current;
      if (d) {
        if (mutedRef.current) {
          mutedRef.current = false;
          setMuted(false);
          try {
            localStorage.setItem(MUTE_KEY, "0");
          } catch {
            // ignore
          }
        }
        startGuide(d.steps, d.onStepActivate);
      }
      return;
    }
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    try {
      localStorage.setItem(MUTE_KEY, next ? "1" : "0");
    } catch {
      // ignore
    }
    if (next) {
      // Muted: stop the sound and hide the highlight + caption.
      stopAudio();
      clearHighlight();
      setPlaying(false);
    } else {
      // Unmuted: resume the same step from the beginning of its clip.
      setPlaying(true);
      setPlayNonce((n) => n + 1);
    }
  }, [oneOff, startGuide, stopAudio, clearHighlight]);

  const playAfterSubmit = useCallback(() => {
    // Respect the mic mute state: a muted user hears nothing.
    if (mutedRef.current) return;
    stopAudio();
    clearHighlight();
    setOneOff(AFTER_SUBMIT_STEP);
    setPlaying(true);
    setPlayNonce((n) => n + 1);
  }, [stopAudio, clearHighlight]);

  const registerDefault = useCallback(
    (s: GuideStep[], onStepActivate?: (st: GuideStep) => void) => {
      // A guide still running from ANOTHER page (different step list) is
      // stopped — its narration belongs to that page, not this one. The
      // same list (re-registering on this page) is left alone.
      if (stepsRef.current && stepsRef.current !== s) stopGuide();
      defaultRef.current = { steps: s, onStepActivate };
    },
    [stopGuide]
  );

  const handleEnded = useCallback(() => {
    handleStepEnd();
  }, [handleStepEnd]);

  const handleAudioError = useCallback(() => {
    if (step) speakFallback(step, handleStepEnd, stayOnStep);
  }, [step, handleStepEnd, stayOnStep, speakFallback]);

  const value = useMemo(
    () => ({
      muted,
      guideActive,
      playing,
      currentStep: step,
      toggleMic,
      startGuide,
      closeGuide,
      stopGuide,
      advanceGuide,
      jumpGuideToTab,
      playAfterSubmit,
      registerDefault,
    }),
    [
      muted,
      guideActive,
      playing,
      step,
      toggleMic,
      startGuide,
      closeGuide,
      stopGuide,
      advanceGuide,
      jumpGuideToTab,
      playAfterSubmit,
      registerDefault,
    ]
  );

  const captionText = step ? step.text : "";
  const captionShort = captionText.length > 110 ? `${captionText.slice(0, 110)}…` : captionText;

  return (
    <GuideContext.Provider value={value}>
      {children}
      <audio ref={audioRef} onEnded={handleEnded} onError={handleAudioError} preload="auto" className="hidden" />
      {caption && step && !muted && playing && !oneOff && (
        <div
          className="fixed z-[60] rounded-xl border border-[#1B5E20]/40 bg-white p-3 shadow-xl"
          style={{ top: caption.top, left: caption.left, width: caption.width }}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="font-serif-bn text-sm font-bold text-[#123D16]">{step.title}</p>
            <button
              onClick={closeGuide}
              aria-label="গাইড বন্ধ করুন"
              className="pointer-events-auto shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-600 hover:bg-gray-200"
            >
              ✕
            </button>
          </div>
          <p className="pointer-events-none mt-1 text-xs leading-relaxed text-gray-600">{captionShort}</p>
        </div>
      )}
    </GuideContext.Provider>
  );
}

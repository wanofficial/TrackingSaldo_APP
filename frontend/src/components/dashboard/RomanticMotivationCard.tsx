"use client";

import { Heart, SkipForward, Sparkles, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { romanticMessages } from "@/constants/romanticMessages";
import { cn } from "@/lib/utils";

const MIN_INTERVAL = 8000;
const MAX_INTERVAL = 12000;
const VISIBLE_MS = 4500;
const TRANSITION_MS = 450;

function randomBetween(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickNextIndex(previous: number, length: number) {
  if (length <= 1) return 0;
  let next = previous;
  while (next === previous) next = Math.floor(Math.random() * length);
  return next;
}

function FloatingDecor() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <span className="romantic-float absolute left-5 top-3 text-sm text-primary/30" style={{ animationDelay: "0s" }}>♥</span>
      <span className="romantic-float absolute right-10 top-4 text-xs text-mauve/35" style={{ animationDelay: "1.2s" }}>✦</span>
      <span className="romantic-float absolute bottom-3 right-6 text-sm text-primary/25" style={{ animationDelay: "2.1s" }}>♥</span>
      <span className="romantic-float absolute bottom-4 left-12 text-[10px] text-mauve/30" style={{ animationDelay: "0.7s" }}>❀</span>
    </div>
  );
}

export function RomanticMotivationCard() {
  const [index, setIndex] = useState(() => Math.floor(Math.random() * romanticMessages.length));
  const [phase, setPhase] = useState<"enter" | "visible" | "exit">("enter");
  const [muted, setMuted] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const indexRef = useRef(index);
  const reducedRef = useRef(reducedMotion);
  const cycleTimer = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);
  const swapTimer = useRef<number | null>(null);
  const enterRaf = useRef<number | null>(null);
  const scheduleCycleRef = useRef<() => void>(() => {});

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  useEffect(() => {
    reducedRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const clearTimers = useCallback(() => {
    if (cycleTimer.current) window.clearTimeout(cycleTimer.current);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    if (swapTimer.current) window.clearTimeout(swapTimer.current);
    if (enterRaf.current) window.cancelAnimationFrame(enterRaf.current);
    cycleTimer.current = hideTimer.current = swapTimer.current = enterRaf.current = null;
  }, []);

  const reveal = useCallback(() => {
    if (reducedRef.current) {
      setPhase("visible");
      return;
    }
    setPhase("enter");
    enterRaf.current = window.requestAnimationFrame(() => setPhase("visible"));
  }, []);

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    if (reducedRef.current) return;
    hideTimer.current = window.setTimeout(() => setPhase("exit"), VISIBLE_MS);
  }, []);

  const showIndex = useCallback((nextIndex: number, withTransition: boolean) => {
    const apply = () => {
      setIndex(nextIndex);
      reveal();
      scheduleHide();
    };

    if (!withTransition || reducedRef.current) {
      apply();
      return;
    }

    setPhase("exit");
    swapTimer.current = window.setTimeout(apply, TRANSITION_MS);
  }, [reveal, scheduleHide]);

  const scheduleCycle = useCallback(() => {
    if (cycleTimer.current) window.clearTimeout(cycleTimer.current);
    cycleTimer.current = window.setTimeout(() => {
      const next = pickNextIndex(indexRef.current, romanticMessages.length);
      showIndex(next, true);
      scheduleCycleRef.current();
    }, randomBetween(MIN_INTERVAL, MAX_INTERVAL));
  }, [showIndex]);

  useEffect(() => {
    scheduleCycleRef.current = scheduleCycle;
  }, [scheduleCycle]);

  useEffect(() => {
    clearTimers();
    reveal();
    scheduleHide();
    scheduleCycle();
    return clearTimers;
  }, [clearTimers, reveal, scheduleHide, scheduleCycle, reducedMotion]);

  const manualNext = () => {
    clearTimers();
    const next = pickNextIndex(indexRef.current, romanticMessages.length);
    showIndex(next, !reducedRef.current);
    scheduleCycle();
  };

  const message = romanticMessages[index];
  const hidden = phase === "exit";

  return (
    <section
      aria-live="polite"
      aria-atomic="true"
      className="relative mb-5 overflow-hidden rounded-2xl border border-border-pink bg-gradient-to-br from-light-pink via-white to-blush p-4 card-shadow sm:p-5"
    >
      <FloatingDecor />
      <div className="relative flex items-start gap-3 sm:gap-4">
        <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/80 text-primary shadow-sm ring-1 ring-border-pink">
          <Heart className={cn("h-5 w-5 fill-primary/20", !reducedMotion && "animate-heartbeat")} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-mauve">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Little love note
            </p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMuted((value) => !value)}
                className={cn(
                  "rounded-lg p-1.5 text-muted transition hover:bg-white/80 hover:text-primary-deep",
                  muted && "bg-white/80 text-primary-deep",
                )}
                aria-label={muted ? "Suara dinonaktifkan" : "Nonaktifkan suara"}
                title="Suara nonaktif secara default"
              >
                <VolumeX className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={manualNext}
                className="rounded-lg p-1.5 text-muted transition hover:bg-white/80 hover:text-primary-deep"
                aria-label="Pesan berikutnya"
                title="Ganti pesan"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="min-h-[3.5rem] sm:min-h-[3rem]">
            <p
              className={cn(
                "text-sm leading-relaxed text-ink sm:text-[15px]",
                !reducedMotion && "transition-all duration-[450ms] ease-out",
                !reducedMotion && (hidden ? "translate-y-2 opacity-0" : "translate-y-0 opacity-100"),
                reducedMotion && "opacity-100",
              )}
            >
              {message.text}
            </p>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-muted">Little reminder from someone who loves you ♡</p>
            <div className="flex items-center gap-1.5" aria-hidden>
              {romanticMessages.map((_, i) => (
                <span
                  key={i}
                  className={cn(
                    "h-1.5 rounded-full transition-all duration-300",
                    i === index ? "w-4 bg-primary/70" : "w-1.5 bg-primary/20",
                  )}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

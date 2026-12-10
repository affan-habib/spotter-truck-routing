"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../lib/motion";

/** At 1× one second of playback is one hour of the trip. */
export const PLAYBACK_SPEEDS = [1, 2, 4] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

/** The slider's step. Pausing settles on it, so the slider and the truck agree. */
export const HOUR_STEP = 0.25;
/** Longest jump per frame, so returning to a background tab does not skip ahead. */
const MAX_FRAME_MS = 100;

/**
 * Owns the moment of the trip being shown, in hours after departure, and the animation that
 * advances it. Playback runs to `endHour` and stops there; playing again starts over. With
 * reduced motion it moves in whole hours instead of gliding.
 */
export function useTripPlayback(endHour: number, maxHour: number) {
  const [hour, setHourState] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const hourRef = useRef(0);

  const commit = useCallback((next: number) => {
    hourRef.current = next;
    setHourState(next);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const inSteps = prefersReducedMotion();
    let last = performance.now();
    let pendingHours = 0;
    let frame = requestAnimationFrame(function tick(now) {
      pendingHours += (Math.min(now - last, MAX_FRAME_MS) / 1000) * speed;
      last = now;
      if (!inSteps || pendingHours >= 1) {
        const next = hourRef.current + (inSteps ? 1 : pendingHours);
        pendingHours = 0;
        if (next >= endHour) {
          commit(endHour);
          setPlaying(false);
          return;
        }
        commit(next);
      }
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, endHour, commit]);

  const pause = useCallback(() => {
    setPlaying(false);
    commit(Math.round(hourRef.current / HOUR_STEP) * HOUR_STEP);
  }, [commit]);

  const play = useCallback(() => {
    if (hourRef.current >= endHour) commit(0);
    setPlaying(true);
  }, [commit, endHour]);

  /** Moves to a moment and stops playing. */
  const seek = useCallback((next: number) => {
    setPlaying(false);
    commit(Math.max(0, Math.min(maxHour, next)));
  }, [commit, maxHour]);

  return { hour, playing, speed, setSpeed, play, pause, seek };
}

"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

const STEP_MS = 400;

/**
 * Owns the forecast animation timer: while playing it advances the hour every STEP_MS and
 * wraps from the last hour to 0. Playback reports `false` whenever it is not `enabled`.
 */
export function useForecastPlayback(
  maxHour: number,
  setHour: Dispatch<SetStateAction<number>>,
  enabled: boolean,
) {
  const [playing, setPlaying] = useState(false);
  const active = playing && enabled;

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setHour((h) => (h >= maxHour ? 0 : h + 1)), STEP_MS);
    return () => window.clearInterval(timer);
  }, [active, maxHour, setHour]);

  return { playing: active, setPlaying };
}

"use client";

import { memo, useEffect, useRef, useState } from "react";
import type { Checkpoint, RouteOption, Weather } from "../api/types";
import { formatMiles } from "../lib/format";
import { isCompactLayout } from "../lib/layout";
import { RISK_COLOR, RISK_LABEL, RISK_TINT } from "../lib/risk";
import { formatTripTime } from "../lib/tripTime";

interface Props {
  route: RouteOption;
  /** The checkpoint whose weather the truck panel shows. */
  currentIndex: number;
  timeZone: string;
  /** Moves the truck to a checkpoint. */
  onGoTo: (checkpoint: Checkpoint) => void;
}

/**
 * Every checkpoint of the selected route in driving order: the text alternative to the dots on
 * the map. The list follows the truck, and choosing a checkpoint moves the truck there. It is
 * open where it has a column of its own, and folded on phones, where it would push the route cards
 * far down the page.
 * Memoised, so during playback it only renders when the truck reaches another checkpoint.
 */
export const CheckpointList = memo(function CheckpointList({ route, currentIndex, timeZone, onGoTo }: Props) {
  const [open, setOpen] = useState(() => !isCompactLayout());
  const listRef = useRef<HTMLOListElement | null>(null);

  // Scrolls the list itself, never the page around it.
  useEffect(() => {
    const list = listRef.current;
    const row = list?.children[currentIndex] as HTMLElement | undefined;
    if (!open || !list || !row) return;
    const above = row.offsetTop - list.scrollTop;
    if (above < 0 || above + row.offsetHeight > list.clientHeight) {
      list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 3;
    }
  }, [currentIndex, open, route]);

  return (
    <section aria-labelledby="checkpoints-heading"
      className="flex flex-col border-t border-neutral-200 lg:min-h-40 lg:flex-1">
      <h2 id="checkpoints-heading">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="checkpoint-list"
          className="flex min-h-12 w-full items-center justify-between gap-2 px-4 text-left text-sm font-medium text-ink hover:bg-neutral-50 focus-ring xl:px-5">
          <span>Checkpoints <span className="font-normal text-neutral-600">({route.checkpoints.length})</span></span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
            strokeLinejoin="round" aria-hidden
            className={`shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </h2>
      <ol id="checkpoint-list" ref={listRef} hidden={!open} aria-label={`Checkpoints on ${route.name}`}
        className="relative px-2 pb-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain xl:px-3">
        {route.checkpoints.map((cp) => (
          <CheckpointRow key={cp.index} checkpoint={cp} current={cp.index === currentIndex} timeZone={timeZone} onGoTo={onGoTo} />
        ))}
      </ol>
    </section>
  );
});

function CheckpointRow({ checkpoint, current, timeZone, onGoTo }: {
  checkpoint: Checkpoint; current: boolean; timeZone: string; onGoTo: (checkpoint: Checkpoint) => void;
}) {
  const { risk_level: level, risk_reasons: reasons } = checkpoint;
  const risky = level !== "low";
  return (
    <li>
      <button type="button" onClick={() => onGoTo(checkpoint)} aria-current={current ? "step" : undefined}
        className={`flex min-h-11 w-full items-start gap-3 rounded-lg px-2 py-1.5 text-left focus-ring
          ${current ? "bg-neutral-100" : "hover:bg-neutral-50"}`}>
        <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${current ? "ring-2 ring-ink ring-offset-2" : ""}`}
          style={{ background: RISK_COLOR[level] }} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2 text-sm tabular-nums">
            <span className="font-semibold text-ink">{formatTripTime(checkpoint.eta, timeZone)}</span>
            <span className="text-neutral-600">{checkpoint.mile === 0 ? "Start" : formatMiles(checkpoint.mile)}</span>
          </span>
          <span className="block text-xs leading-5 text-neutral-600">
            {risky ? reasons.join(", ") : describeWeather(checkpoint.weather)}
          </span>
        </span>
        <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${risky ? "" : "sr-only"}`}
          style={{ background: RISK_TINT[level].background, color: RISK_TINT[level].text }}>
          {RISK_LABEL[level]}<span className="sr-only"> risk</span>
        </span>
      </button>
    </li>
  );
}

function describeWeather(w: Weather): string {
  const parts = [`wind ${Math.round(w.wind_mph)} mph`];
  if (w.rain_in_hr > 0) parts.push(`rain ${w.rain_in_hr} in/hr`);
  if (w.snow_in_hr > 0) parts.push(`snow ${w.snow_in_hr} in/hr`);
  return `${w.summary}, ${parts.join(", ")}`;
}

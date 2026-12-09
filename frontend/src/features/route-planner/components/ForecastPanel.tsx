"use client";

import type { Ref } from "react";
import { RISK_LEVELS } from "../api/types";
import { formatEta } from "../lib/format";
import { RISK_COLOR, RISK_LABEL } from "../lib/risk";

interface Props {
  departureTime: string | null;
  maxHour: number;
  hour: number;
  onHourChange: (hour: number) => void;
  showHeatmap: boolean;
  onShowHeatmapChange: (show: boolean) => void;
  playing: boolean;
  onPlayingChange: (playing: boolean) => void;
  ref?: Ref<HTMLDivElement>;
}

/** Map overlay: risk legend, heatmap toggle and the 0–48 h forecast slider. */
export function ForecastPanel({
  departureTime, maxHour, hour, onHourChange, showHeatmap, onShowHeatmapChange, playing, onPlayingChange, ref,
}: Props) {
  const hasPlan = departureTime !== null;
  const at = hasPlan ? formatEta(new Date(Date.parse(departureTime) + hour * 3_600_000).toISOString()) : "";

  return (
    <div ref={ref} className="space-y-2 rounded-lg bg-white/95 px-3 py-2.5 shadow-lg ring-1 ring-slate-900/10 backdrop-blur sm:px-4">
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-700" aria-label="Risk level colours">
        {RISK_LEVELS.map((l) => (
          <li key={l} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: RISK_COLOR[l] }} aria-hidden />
            {RISK_LABEL[l]}
          </li>
        ))}
      </ul>
      {hasPlan && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <label className="flex min-h-9 items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={showHeatmap} onChange={(e) => onShowHeatmapChange(e.target.checked)}
              aria-keyshortcuts="H" className="h-4 w-4 accent-sky-700" />
            Weather heatmap
          </label>
          <button type="button" onClick={() => onPlayingChange(!playing)} disabled={!showHeatmap}
            aria-keyshortcuts="P"
            className="min-h-9 rounded-md border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100
              focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 disabled:opacity-50">
            {playing ? "Pause" : "Play"}
            <span className="sr-only"> forecast animation</span>
          </button>
          <div className="flex min-w-[min(100%,16rem)] flex-1 items-center gap-3">
            <span className="whitespace-nowrap text-xs font-medium tabular-nums text-slate-700" aria-hidden>
              +{hour} h
            </span>
            <input type="range" min={0} max={maxHour} step={1} value={hour} disabled={!showHeatmap}
              onChange={(e) => { onPlayingChange(false); onHourChange(Number(e.target.value)); }}
              aria-label="Forecast hour" aria-valuetext={`${hour} hours after departure, ${at}`}
              aria-keyshortcuts="[ ]" className="forecast-range w-full" />
            <span className="whitespace-nowrap text-xs tabular-nums text-slate-600">{at}</span>
          </div>
        </div>
      )}
    </div>
  );
}

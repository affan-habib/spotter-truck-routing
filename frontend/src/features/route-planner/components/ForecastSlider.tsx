"use client";

import { useEffect, useId, useState } from "react";
import { formatEta } from "../lib/format";

const PLAY_STEP_MS = 350;

interface Props {
  departureTime: string;
  maxHour: number;
  hour: number;
  onHourChange: (hour: number) => void;
  showHeatmap: boolean;
  onShowHeatmapChange: (show: boolean) => void;
}

export function ForecastSlider({
  departureTime, maxHour, hour, onHourChange, showHeatmap, onShowHeatmapChange,
}: Props) {
  const id = useId();
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      onHourChange(hour >= maxHour ? 0 : hour + 1);
    }, PLAY_STEP_MS);
    return () => window.clearInterval(timer);
  }, [playing, hour, maxHour, onHourChange]);

  const at = new Date(Date.parse(departureTime) + hour * 3_600_000).toISOString();

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-white/95 px-4 py-3 shadow-lg ring-1 ring-slate-900/10 backdrop-blur">
      <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
        <input type="checkbox" checked={showHeatmap} onChange={(e) => onShowHeatmapChange(e.target.checked)}
          className="h-4 w-4 accent-sky-700" />
        Weather heatmap
      </label>
      <button type="button" onClick={() => setPlaying((p) => !p)} disabled={!showHeatmap}
        aria-label={playing ? "Pause forecast animation" : "Play forecast animation"}
        className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100
          focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 disabled:opacity-50">
        {playing ? "Pause" : "Play"}
      </button>
      <div className="flex min-w-56 flex-1 items-center gap-3">
        <label htmlFor={id} className="whitespace-nowrap text-xs font-medium text-slate-700">
          Forecast +{hour} h
        </label>
        <input id={id} type="range" min={0} max={maxHour} step={1} value={hour} disabled={!showHeatmap}
          onChange={(e) => { setPlaying(false); onHourChange(Number(e.target.value)); }}
          aria-valuetext={`${hour} hours after departure, ${formatEta(at)}`}
          className="w-full accent-sky-700" />
        <span className="whitespace-nowrap text-xs tabular-nums text-slate-600">{formatEta(at)}</span>
      </div>
    </div>
  );
}

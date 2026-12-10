"use client";

import { formatDuration } from "../lib/format";
import { HOUR_MS, type RouteTrack, type TruckState } from "../lib/playback";
import { formatTripTime, type TripZone } from "../lib/tripTime";
import { HOUR_STEP, PLAYBACK_SPEEDS, type PlaybackSpeed } from "../hooks/useTripPlayback";
import { RISK_LABEL } from "../lib/risk";
import { RiskLegend } from "./RiskLegend";
import { RiskStrip } from "./RiskStrip";

interface Props {
  track: RouteTrack;
  truck: TruckState;
  zone: TripZone;
  maxHour: number;
  playing: boolean;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (hour: number) => void;
  speed: PlaybackSpeed;
  onSpeedChange: (speed: PlaybackSpeed) => void;
}

/**
 * The 0–48 hour forecast slider and the trip's timeline in one: it moves the truck along the
 * selected route, and the heatmap and the "Current checkpoint" panel follow. The coloured part of the
 * track is the trip itself, rated like the route; the rest is the forecast after arrival.
 */
export function PlaybackBar({
  track, truck, zone, maxHour, playing, onPlay, onPause, onSeek, speed, onSpeedChange,
}: Props) {
  const { hour } = truck;
  const at = (h: number) => formatTripTime(track.departureMs + h * HOUR_MS, zone.id);
  const tripShare = Math.min(1, track.arrivalHour / maxHour);
  const beyondForecast = track.arrivalHour > maxHour;
  // Announced by screen readers while the slider has focus, so it changes in slider steps.
  const step = Math.round(hour / HOUR_STEP) * HOUR_STEP;

  return (
    <section aria-label="Trip playback" className="border-t border-neutral-200 bg-white px-4 pb-3 pt-3 sm:px-5">
      <RiskLegend className="mb-3 flex flex-wrap gap-x-3 gap-y-1 sm:hidden" />
      <div className="flex items-center gap-3">
        <button type="button" onClick={playing ? onPause : onPlay} aria-keyshortcuts="P"
          aria-label={playing ? "Pause trip" : "Play trip"}
          className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-ink text-white hover:bg-neutral-700 focus-ring">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            {playing
              ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
              : <path d="M7 4l13 8-13 8z" />}
          </svg>
        </button>
        <div className="min-w-0 flex-1 tabular-nums">
          <p className="text-xl font-bold leading-tight tracking-tight text-ink max-[374px]:text-lg">{at(hour)}</p>
          <p className="text-sm text-neutral-600">
            {truck.arrived ? `Arrived ${at(track.arrivalHour)}` : `Arrives ${at(track.arrivalHour)}`}
            <span className="max-sm:hidden"> · {formatDuration(Math.round(hour * 60))} after departure</span>
          </p>
        </div>
        <fieldset className="flex shrink-0 rounded-full bg-neutral-100 p-1">
          <legend className="sr-only">Playback speed</legend>
          {PLAYBACK_SPEEDS.map((value) => (
            <label key={value} className="flex h-9 min-w-10 max-[374px]:min-w-8 cursor-pointer items-center justify-center rounded-full text-sm font-medium text-ink
              has-checked:bg-white has-checked:shadow-sm has-focus-visible:ring-2 has-focus-visible:ring-blue-600">
              <input type="radio" name="playback-speed" value={value} checked={speed === value}
                onChange={() => onSpeedChange(value)} className="sr-only" />
              {value}×
            </label>
          ))}
        </fieldset>
      </div>

      <div className="relative mt-1">
        {/* Inset by half the thumb, so a moment on the track lines up with the thumb's centre. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-3 top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-neutral-200">
          <div style={{ width: `${tripShare * 100}%` }} className="h-full overflow-hidden">
            <div style={{ width: `${Math.max(1, track.arrivalHour / maxHour) * 100}%` }} className="h-full">
              <RiskStrip track={track} by="hours" className="h-full" />
            </div>
          </div>
        </div>
        <input type="range" min={0} max={maxHour} step={playing ? "any" : HOUR_STEP} value={hour}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="Forecast hour" aria-keyshortcuts="[ ]"
          aria-valuetext={`${step} hours after departure, ${at(step)}, ${truck.arrived ? "arrived" : `mile ${Math.round(truck.mile)}`}, ${RISK_LABEL[truck.checkpoint.risk_level]} risk`}
          className="trip-range relative block w-full" />
      </div>
      <div aria-hidden className="relative mx-3 h-4 text-xs text-neutral-600 tabular-nums">
        {[0, 12, 24, 36, 48].filter((h) => h <= maxHour).map((h) => (
          <span key={h} style={{ left: `${(h / maxHour) * 100}%` }}
            className={`absolute whitespace-nowrap ${h === 0 ? "-ml-3" : h === maxHour ? "-mr-3 -translate-x-full pl-3" : "-translate-x-1/2"}`}>
            {h === 0 ? "Leave" : `+${h} h`}
          </span>
        ))}
      </div>
      {beyondForecast && (
        <p className="mt-2 text-xs text-neutral-600">
          This trip is longer than the 48-hour heatmap, so the timeline stops before arrival. The checkpoint list covers all of it.
        </p>
      )}
    </section>
  );
}

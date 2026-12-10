"use client";

import { memo, useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { RISK_LEVELS } from "../api/types";
import { formatDuration, formatMiles } from "../lib/format";
import { isCompactLayout } from "../lib/layout";
import { scrollBehavior } from "../lib/motion";
import type { RouteTrack } from "../lib/playback";
import { handleRadioGroupKey } from "../lib/radioGroup";
import { RISK_LABEL } from "../lib/risk";
import { routeColor } from "../lib/routeStyle";
import { formatTripTime } from "../lib/tripTime";
import { describeWorst } from "../lib/worstWeather";
import { RiskStrip } from "./RiskStrip";

interface Props {
  /** Best first. */
  tracks: RouteTrack[];
  recommendedId: string;
  selectedId: string;
  timeZone: string;
  onSelect: (id: string) => void;
}

/** Memoised, so playback does not re-render the cards. */
export const RouteList = memo(function RouteList({
  tracks, recommendedId, selectedId, timeZone, onSelect,
}: Props) {
  const ids = tracks.map((track) => track.route.id);
  const fastestMinutes = Math.min(...tracks.map((track) => track.route.duration_minutes));

  // Keep the selected card visible in its panel when the selection changes from the map or a
  // shortcut. On small screens the cards are below the map, and the page must not jump to them.
  const cardRefs = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    if (isCompactLayout()) return;
    cardRefs.current.get(selectedId)?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
  }, [selectedId]);

  return (
    <section aria-labelledby="routes-heading" className="space-y-3">
      <h2 id="routes-heading" className="text-lg font-semibold tracking-tight text-ink">Choose a route</h2>

      <div role="radiogroup" aria-labelledby="routes-heading" className="space-y-2">
        {tracks.map((track, i) => (
          <RouteCard
            key={track.route.id}
            track={track}
            timeZone={timeZone}
            recommended={track.route.id === recommendedId}
            fastest={tracks.length > 1 && track.route.duration_minutes === fastestMinutes}
            selected={track.route.id === selectedId}
            onSelect={onSelect}
            onKeyDown={(e) => handleRadioGroupKey(e, ids, i, onSelect)}
            cardRef={(el) => {
              if (el) cardRefs.current.set(track.route.id, el);
              else cardRefs.current.delete(track.route.id);
            }}
          />
        ))}
      </div>
    </section>
  );
});

function RouteCard({ track, timeZone, recommended, fastest, selected, onSelect, onKeyDown, cardRef }: {
  track: RouteTrack;
  timeZone: string;
  recommended: boolean;
  fastest: boolean;
  selected: boolean;
  onSelect: (id: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  cardRef: (el: HTMLElement | null) => void;
}) {
  const { route } = track;
  const { summary } = route;
  const arrival = formatTripTime(route.checkpoints[route.checkpoints.length - 1].eta, timeZone);
  const parts = RISK_LEVELS.filter((l) => summary.miles_by_level[l] > 0);
  const milesText = parts.map((l) => `${RISK_LABEL[l]} ${Math.round(summary.miles_by_level[l])} mi`).join(", ");
  const worst = describeWorst(route, track.stretches);
  // role="radio" makes the card's children presentational, so give it one clear name.
  const label =
    `${route.name}${recommended ? ", recommended" : ""}${fastest ? ", fastest" : ""}. Arrives ${arrival}, ${formatDuration(route.duration_minutes)}, ` +
    `${formatMiles(route.distance_miles)}. ${worst}. Highest risk ${RISK_LABEL[summary.worst_level]}, ` +
    `average risk ${summary.average_risk.toFixed(2)} of 4. Miles by risk: ${milesText}.`;

  return (
    <div
      ref={cardRef}
      role="radio"
      aria-checked={selected}
      aria-label={label}
      tabIndex={selected ? 0 : -1}
      onClick={() => onSelect(route.id)}
      onKeyDown={onKeyDown}
      className={`relative cursor-pointer rounded-xl border-2 bg-white py-3.5 pl-5 pr-4 text-sm text-neutral-600 tabular-nums transition-colors focus-ring motion-reduce:transition-none
        ${selected ? "border-ink" : "border-neutral-200 hover:border-neutral-400"}`}
    >
      {/* The colour of the route's line and label on the map. */}
      <span aria-hidden style={{ background: routeColor(route) }} className="absolute inset-y-3.5 left-1.5 w-1 rounded-full" />
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="mr-auto text-base font-semibold text-ink">{route.name}</span>
        {recommended && <Tag className="bg-emerald-100 text-emerald-900">Recommended</Tag>}
        {fastest && <Tag className="bg-neutral-100 text-ink">Fastest</Tag>}
      </div>
      <p className="mt-1 text-ink">Arrives {arrival}</p>
      <p>{formatDuration(route.duration_minutes)} · {formatMiles(route.distance_miles)}</p>
      <RiskStrip track={track} by="miles" className="my-2.5 h-1.5 rounded-full" />
      <p>{worst}</p>
      <p>Average risk {summary.average_risk.toFixed(2)} of 4</p>
    </div>
  );
}

function Tag({ className, children }: { className: string; children: ReactNode }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>;
}

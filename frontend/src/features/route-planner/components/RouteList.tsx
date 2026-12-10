"use client";

import { memo, useEffect, useRef, type KeyboardEvent } from "react";
import { RISK_LEVELS } from "../api/types";
import { formatDuration, formatMiles } from "../lib/format";
import { isCompactLayout } from "../lib/layout";
import { scrollBehavior } from "../lib/motion";
import type { RouteTrack } from "../lib/playback";
import { handleRadioGroupKey } from "../lib/radioGroup";
import { describeWorst } from "../lib/recommendation";
import { RISK_LABEL } from "../lib/risk";
import { formatTripTime } from "../lib/tripTime";
import { CheckpointTable } from "./CheckpointTable";
import { RiskStrip } from "./RiskStrip";
import { RouteChip } from "./RouteChip";

interface Props {
  /** Best first. */
  tracks: RouteTrack[];
  recommendedId: string;
  recommendationReason: string;
  selectedId: string;
  timeZone: string;
  onSelect: (id: string) => void;
  onShowCheckpoint: (routeId: string, index: number) => void;
}

/** Memoised, so playback does not re-render the cards and the checkpoint table. */
export const RouteList = memo(function RouteList({
  tracks, recommendedId, recommendationReason, selectedId, timeZone, onSelect, onShowCheckpoint,
}: Props) {
  const ids = tracks.map((track) => track.route.id);
  const selected = tracks.find((track) => track.route.id === selectedId)?.route;

  // Keep the selected card visible in its panel when the selection changes from the map or a
  // shortcut. On small screens the cards are below the map, and the page must not jump to them.
  const cardRefs = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    if (isCompactLayout()) return;
    cardRefs.current.get(selectedId)?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
  }, [selectedId]);

  return (
    <section aria-labelledby="routes-heading" className="space-y-3">
      <div>
        <h2 id="routes-heading" className="text-xl font-bold tracking-tight text-ink">Choose a route</h2>
        {/* Small screens show the reason above the map instead, next to the route picker. */}
        <p className="mt-1 text-sm leading-normal text-neutral-700 max-lg:hidden">{recommendationReason}</p>
      </div>

      <div role="radiogroup" aria-labelledby="routes-heading" className="space-y-2">
        {tracks.map((track, i) => (
          <RouteCard
            key={track.route.id}
            track={track}
            timeZone={timeZone}
            recommended={track.route.id === recommendedId}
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

      {selected && <CheckpointTable route={selected} timeZone={timeZone} onShowCheckpoint={onShowCheckpoint} />}
    </section>
  );
});

function RouteCard({ track, timeZone, recommended, selected, onSelect, onKeyDown, cardRef }: {
  track: RouteTrack;
  timeZone: string;
  recommended: boolean;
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
    `${route.name}${recommended ? ", recommended" : ""}. Arrives ${arrival}, ${formatDuration(route.duration_minutes)}, ` +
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
      className={`cursor-pointer rounded-xl border-2 bg-white p-4 transition-colors focus-ring motion-reduce:transition-none
        ${selected ? "border-ink" : "border-neutral-200 hover:border-neutral-400"}`}
    >
      <div className="flex items-center gap-2">
        <RouteChip route={route} />
        <span className="text-base font-semibold tracking-tight text-ink">{route.name}</span>
        {recommended && (
          <span className="ml-auto rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
            Recommended
          </span>
        )}
      </div>
      <p className="mt-2 text-xl font-bold leading-tight tracking-tight text-ink tabular-nums">Arrive {arrival}</p>
      <p className="text-sm text-neutral-600 tabular-nums">
        {formatDuration(route.duration_minutes)} · {formatMiles(route.distance_miles)}
      </p>
      <RiskStrip track={track} by="miles" className="mt-3 h-2 rounded-full" />
      <p className="mt-2 text-sm font-medium text-ink">{worst}</p>
      <p className="mt-0.5 text-xs text-neutral-600 tabular-nums">
        {parts.length > 1 ? `${milesText} · ` : ""}Average risk {summary.average_risk.toFixed(2)} of 4
      </p>
    </div>
  );
}

"use client";

import { memo, useEffect, useRef, type KeyboardEvent } from "react";
import { RISK_LEVELS, type RouteOption } from "../api/types";
import { formatDuration, formatMiles } from "../lib/format";
import { scrollBehavior } from "../lib/motion";
import { handleRadioGroupKey } from "../lib/radioGroup";
import { RISK_COLOR, RISK_LABEL } from "../lib/risk";
import { CheckpointTable } from "./CheckpointTable";
import { RiskBadge } from "./RiskBadge";

interface Props {
  routes: RouteOption[];
  recommendedId: string;
  recommendationReason: string;
  selectedId: string;
  onSelect: (id: string) => void;
  onShowCheckpoint: (routeId: string, index: number) => void;
  /** Shown on small screens, where the map is a separate view. */
  onShowMap: () => void;
}

export const RouteList = memo(function RouteList({
  routes, recommendedId, recommendationReason, selectedId, onSelect, onShowCheckpoint, onShowMap,
}: Props) {
  const ordered = [...routes].sort((a, b) => a.rank - b.rank);
  const ids = ordered.map((r) => r.id);
  const selected = routes.find((r) => r.id === selectedId);
  const everyRouteHasNoTravel = routes.every((r) => r.summary.miles_by_level.no_travel > 0);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  // Keep the selected card visible when the selection changes from the map or a shortcut.
  const cardRefs = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    cardRefs.current.get(selectedId)?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
  }, [selectedId]);

  return (
    <section aria-labelledby="routes-heading" className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="routes-heading" className="text-sm font-semibold text-slate-900">Route options</h2>
          <p className="mt-1 text-xs text-slate-700">{recommendationReason}</p>
          <p className="mt-1 text-[11px] text-slate-500">Times are shown in your time zone ({timeZone}).</p>
        </div>
        <button type="button" onClick={onShowMap}
          className="min-h-10 shrink-0 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800
            hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 lg:hidden">
          View map
        </button>
      </div>

      {everyRouteHasNoTravel && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
          Every route crosses <strong>No Travel</strong> conditions at this departure time. Consider a
          later departure.
        </p>
      )}

      <div role="radiogroup" aria-labelledby="routes-heading" className="space-y-2">
        {ordered.map((route, i) => (
          <RouteCard
            key={route.id}
            route={route}
            recommended={route.id === recommendedId}
            selected={route.id === selectedId}
            onSelect={onSelect}
            onKeyDown={(e) => handleRadioGroupKey(e, ids, i, onSelect)}
            cardRef={(el) => {
              if (el) cardRefs.current.set(route.id, el);
              else cardRefs.current.delete(route.id);
            }}
          />
        ))}
      </div>

      {selected && <CheckpointTable route={selected} onShowCheckpoint={onShowCheckpoint} />}
    </section>
  );
});

function RouteCard({ route, recommended, selected, onSelect, onKeyDown, cardRef }: {
  route: RouteOption;
  recommended: boolean;
  selected: boolean;
  onSelect: (id: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  cardRef: (el: HTMLElement | null) => void;
}) {
  const { summary } = route;
  const parts = RISK_LEVELS.filter((l) => summary.miles_by_level[l] > 0);
  const milesText = parts.map((l) => `${RISK_LABEL[l]} ${Math.round(summary.miles_by_level[l])} mi`).join(", ");
  // role="radio" makes the card's children presentational, so give it one clear name.
  const label =
    `${route.name}${recommended ? ", recommended" : ""}. ${formatMiles(route.distance_miles)}, ` +
    `travel time ${formatDuration(route.duration_minutes)}, average risk ${summary.average_risk.toFixed(2)} of 4, ` +
    `highest risk ${RISK_LABEL[summary.worst_level]}. Miles by risk: ${milesText}.`;

  return (
    <div
      ref={cardRef}
      role="radio"
      aria-checked={selected}
      aria-label={label}
      tabIndex={selected ? 0 : -1}
      onClick={() => onSelect(route.id)}
      onKeyDown={onKeyDown}
      className={`cursor-pointer rounded-lg border bg-white p-3 transition-shadow focus:outline-none
        focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2
        ${selected ? "border-sky-600 shadow-md ring-1 ring-sky-600" : "border-slate-200 hover:border-slate-300"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-slate-900">{route.name}</span>
        <span className="flex flex-wrap items-center gap-1.5">
          {recommended && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
              Recommended
            </span>
          )}
          <RiskBadge level={summary.worst_level} prefix="Highest" />
        </span>
      </div>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
        <Stat label="Distance" value={formatMiles(route.distance_miles)} />
        <Stat label="Travel time" value={formatDuration(route.duration_minutes)} />
        <Stat label="Average risk" value={`${summary.average_risk.toFixed(2)} / 4`} />
      </dl>
      <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-slate-100">
        {parts.map((l) => (
          <div key={l} style={{ width: `${(summary.miles_by_level[l] / route.distance_miles) * 100}%`, background: RISK_COLOR[l] }} />
        ))}
      </div>
      <p className="mt-1 text-[11px] text-slate-600">{milesText}</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-medium tabular-nums text-slate-900">{value}</dd>
    </div>
  );
}

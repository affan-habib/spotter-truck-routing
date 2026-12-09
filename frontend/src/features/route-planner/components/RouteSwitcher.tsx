"use client";

import type { RouteOption } from "../api/types";
import { formatDuration } from "../lib/format";
import { handleRadioGroupKey } from "../lib/radioGroup";
import { RISK_COLOR, RISK_LABEL } from "../lib/risk";

interface Props {
  routes: RouteOption[];
  recommendedId: string;
  selectedId: string;
  onSelect: (id: string) => void;
}

/** Compact route picker shown over the map on small screens, where the route list is hidden. */
export function RouteSwitcher({ routes, recommendedId, selectedId, onSelect }: Props) {
  const ordered = [...routes].sort((a, b) => a.rank - b.rank);
  const ids = ordered.map((r) => r.id);
  return (
    <div role="radiogroup" aria-label="Route" className="flex gap-1 rounded-lg bg-white/95 p-1 shadow-lg ring-1 ring-slate-900/10 backdrop-blur">
      {ordered.map((route, i) => {
        const selected = route.id === selectedId;
        const recommended = route.id === recommendedId;
        return (
          <div
            key={route.id}
            role="radio"
            aria-checked={selected}
            aria-label={`${route.name}${recommended ? ", recommended" : ""}, ${formatDuration(route.duration_minutes)}, highest risk ${RISK_LABEL[route.summary.worst_level]}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(route.id)}
            onKeyDown={(e) => handleRadioGroupKey(e, ids, i, onSelect)}
            className={`flex min-h-11 flex-1 cursor-pointer flex-col items-center justify-center rounded-md px-2 text-xs
              focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600
              ${selected ? "bg-sky-700 text-white" : "text-slate-800 hover:bg-slate-100"}`}
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <span className="h-2 w-2 rounded-full ring-1 ring-white" style={{ background: RISK_COLOR[route.summary.worst_level] }} />
              {route.name}
              {recommended && <span aria-hidden>★</span>}
            </span>
            <span className={selected ? "text-sky-100" : "text-slate-500"}>{formatDuration(route.duration_minutes)}</span>
          </div>
        );
      })}
    </div>
  );
}

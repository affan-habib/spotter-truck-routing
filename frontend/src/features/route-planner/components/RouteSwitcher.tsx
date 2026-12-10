"use client";

import type { RouteOption } from "../api/types";
import { formatDuration } from "../lib/format";
import { handleRadioGroupKey } from "../lib/radioGroup";
import { routeLetter } from "../lib/routeStyle";
import { RISK_COLOR, RISK_LABEL } from "../lib/risk";

interface Props {
  /** Best first. */
  routes: RouteOption[];
  recommendedId: string;
  selectedId: string;
  onSelect: (id: string) => void;
}

/** Compact route picker shown above the map on small screens, where the route cards are below it. */
export function RouteSwitcher({ routes, recommendedId, selectedId, onSelect }: Props) {
  const ids = routes.map((r) => r.id);
  return (
    <div role="radiogroup" aria-label="Route" className="flex gap-2">
      {routes.map((route, i) => {
        const selected = route.id === selectedId;
        const recommended = route.id === recommendedId;
        const risk = RISK_LABEL[route.summary.worst_level];
        return (
          <div
            key={route.id}
            role="radio"
            aria-checked={selected}
            aria-label={`${route.name}${recommended ? ", recommended" : ""}, ${formatDuration(route.duration_minutes)}, highest risk ${risk}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(route.id)}
            onKeyDown={(e) => handleRadioGroupKey(e, ids, i, onSelect)}
            className={`flex min-h-16 min-w-0 flex-1 cursor-pointer flex-col justify-center rounded-xl border-2 bg-white px-2.5 py-2 max-[374px]:px-2 focus-ring
              ${selected ? "border-ink" : "border-neutral-200"}`}
          >
            <span className="truncate text-xs font-medium text-neutral-600">
              <span className="max-[374px]:hidden">{route.name}</span>
              <span className="min-[375px]:hidden">{routeLetter(route)}</span>
              {recommended && " · Best"}
            </span>
            <span className="truncate text-base font-bold tracking-tight max-[374px]:text-sm text-ink tabular-nums">{formatDuration(route.duration_minutes)}</span>
            <span className="flex items-center gap-1 text-xs text-ink">
              <span className="size-2 shrink-0 rounded-full" style={{ background: RISK_COLOR[route.summary.worst_level] }} />
              <span className="truncate">{risk}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

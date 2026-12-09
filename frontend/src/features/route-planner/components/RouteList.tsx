"use client";

import { memo } from "react";
import { RISK_LEVELS, type RouteOption } from "../api/types";
import { formatDuration, formatEta, formatMiles } from "../lib/format";
import { RISK_COLOR, RISK_LABEL } from "../lib/risk";

interface Props {
  routes: RouteOption[];
  recommendedId: string;
  recommendationReason: string;
  selectedId: string;
  onSelect: (id: string) => void;
}

export const RouteList = memo(function RouteList({
  routes, recommendedId, recommendationReason, selectedId, onSelect,
}: Props) {
  const ordered = [...routes].sort((a, b) => a.rank - b.rank);
  return (
    <section aria-labelledby="routes-heading" className="space-y-3">
      <div>
        <h2 id="routes-heading" className="text-sm font-semibold text-slate-900">Route options</h2>
        <p className="mt-1 text-xs text-slate-600">{recommendationReason}</p>
      </div>
      <ul className="space-y-2">
        {ordered.map((route) => (
          <li key={route.id}>
            <RouteCard route={route} recommended={route.id === recommendedId}
              selected={route.id === selectedId} onSelect={onSelect} />
          </li>
        ))}
      </ul>
    </section>
  );
});

function RouteCard({ route, recommended, selected, onSelect }: {
  route: RouteOption; recommended: boolean; selected: boolean; onSelect: (id: string) => void;
}) {
  const { summary } = route;
  return (
    <div className={`rounded-lg border bg-white transition-shadow
      ${selected ? "border-sky-600 shadow-md ring-1 ring-sky-600" : "border-slate-200 hover:border-slate-300"}`}>
      <button type="button" onClick={() => onSelect(route.id)} aria-pressed={selected}
        className="w-full rounded-lg p-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-slate-900">{route.name}</span>
          <span className="flex items-center gap-1.5">
            {recommended && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                Recommended
              </span>
            )}
            <RiskBadge level={summary.worst_level} prefix="Worst" />
          </span>
        </div>
        <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
          <Stat label="Distance" value={formatMiles(route.distance_miles)} />
          <Stat label="Drive time" value={formatDuration(route.duration_minutes)} />
          <Stat label="Avg risk" value={`${summary.average_risk.toFixed(2)} / 4`} />
        </dl>
        <RiskBar milesByLevel={summary.miles_by_level} total={route.distance_miles} />
      </button>
      {selected && <CheckpointTable route={route} />}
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

export function RiskBadge({ level, prefix }: { level: RouteOption["summary"]["worst_level"]; prefix?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
      <span className="h-2 w-2 rounded-full" style={{ background: RISK_COLOR[level] }} aria-hidden />
      {prefix ? `${prefix}: ` : ""}{RISK_LABEL[level]}
    </span>
  );
}

function RiskBar({ milesByLevel, total }: { milesByLevel: RouteOption["summary"]["miles_by_level"]; total: number }) {
  const parts = RISK_LEVELS.filter((l) => milesByLevel[l] > 0);
  const description = parts.map((l) => `${RISK_LABEL[l]} ${Math.round(milesByLevel[l])} mi`).join(", ");
  return (
    <div className="mt-3">
      <div className="flex h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`Miles by risk: ${description}`}>
        {parts.map((l) => (
          <div key={l} style={{ width: `${(milesByLevel[l] / total) * 100}%`, background: RISK_COLOR[l] }} />
        ))}
      </div>
      <p className="mt-1 text-[11px] text-slate-500">{description}</p>
    </div>
  );
}

function CheckpointTable({ route }: { route: RouteOption }) {
  return (
    <details className="border-t border-slate-100 px-3 pb-3 pt-2 text-xs">
      <summary className="cursor-pointer select-none font-medium text-slate-700">
        {route.checkpoints.length} weather checkpoints
      </summary>
      <div className="mt-2 max-h-64 overflow-auto">
        <table className="w-full text-left tabular-nums">
          <thead className="sticky top-0 bg-white text-slate-500">
            <tr><th className="py-1 font-medium">Mile</th><th className="font-medium">ETA</th>
              <th className="font-medium">Weather</th><th className="font-medium">Risk</th></tr>
          </thead>
          <tbody>
            {route.checkpoints.map((cp) => (
              <tr key={cp.index} className="border-t border-slate-100" title={cp.risk_reasons.join("\n") || undefined}>
                <td className="py-1">{Math.round(cp.mile)}</td>
                <td>{formatEta(cp.eta)}</td>
                <td>{cp.weather.summary}, {cp.weather.wind_mph} mph</td>
                <td><RiskBadge level={cp.risk_level} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

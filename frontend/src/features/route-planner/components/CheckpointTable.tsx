"use client";

import type { RouteOption, Weather } from "../api/types";
import { formatEta } from "../lib/format";
import { RiskBadge } from "./RiskBadge";

interface Props {
  route: RouteOption;
  onShowCheckpoint: (routeId: string, index: number) => void;
}

/** Text alternative to the map markers; each mile button flies the map to that checkpoint. */
export function CheckpointTable({ route, onShowCheckpoint }: Props) {
  return (
    <details className="rounded-lg border border-slate-200 bg-white">
      <summary className="cursor-pointer select-none rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800
        focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600">
        Checkpoints on {route.name} ({route.checkpoints.length})
      </summary>
      <div className="relative max-h-80 overflow-auto px-3 pb-3">
        <table className="w-full text-left text-xs tabular-nums">
          <caption className="sr-only">
            Weather checkpoints on {route.name}: mile, arrival time, weather and risk level
          </caption>
          <thead className="sticky top-0 bg-white text-slate-500">
            <tr>
              <th scope="col" className="py-1 pr-2 font-medium">Mile</th>
              <th scope="col" className="py-1 pr-2 font-medium">Arrives</th>
              <th scope="col" className="py-1 pr-2 font-medium">Weather</th>
              <th scope="col" className="py-1 font-medium">Risk</th>
            </tr>
          </thead>
          <tbody>
            {route.checkpoints.map((cp) => {
              const mile = Math.round(cp.mile);
              return (
                <tr key={cp.index} className="border-t border-slate-100 align-top">
                  <td className="py-1 pr-2">
                    <button type="button" onClick={() => onShowCheckpoint(route.id, cp.index)}
                      aria-label={`Show mile ${mile} on the map`}
                      className="min-h-6 min-w-8 rounded px-1 text-left font-medium text-sky-800 underline decoration-dotted
                        underline-offset-2 hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600">
                      {mile}
                    </button>
                  </td>
                  <td className="whitespace-nowrap py-1.5 pr-2">{formatEta(cp.eta)}</td>
                  <td className="py-1.5 pr-2">{describeWeather(cp.weather)}</td>
                  <td className="py-1.5">
                    <RiskBadge level={cp.risk_level} />
                    {cp.risk_reasons.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                        {cp.risk_reasons.map((r) => <li key={r}>{r}</li>)}
                      </ul>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function describeWeather(w: Weather): string {
  const parts = [`wind ${w.wind_mph} mph`];
  if (w.rain_in_hr > 0) parts.push(`rain ${w.rain_in_hr} in/hr`);
  if (w.snow_in_hr > 0) parts.push(`snow ${w.snow_in_hr} in/hr`);
  return `${w.summary}: ${parts.join(", ")}`;
}

"use client";

import type { RouteOption, Weather } from "../api/types";
import { formatTripTime } from "../lib/tripTime";
import { RiskBadge } from "./RiskBadge";

interface Props {
  route: RouteOption;
  timeZone: string;
  onShowCheckpoint: (routeId: string, index: number) => void;
}

/** Text alternative to the map markers; each mile button flies the map to that checkpoint. */
export function CheckpointTable({ route, timeZone, onShowCheckpoint }: Props) {
  return (
    <details className="group rounded-xl border border-neutral-200 bg-white">
      <summary className="flex min-h-12 cursor-pointer select-none list-none items-center justify-between gap-2 rounded-xl px-4 text-sm font-medium text-ink focus-ring [&::-webkit-details-marker]:hidden">
        Checkpoints on {route.name} ({route.checkpoints.length})
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
          aria-hidden className="shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <div className="relative px-4 pb-3">
        <table className="w-full text-left text-xs tabular-nums">
          <caption className="sr-only">
            Weather checkpoints on {route.name}: mile, arrival time, weather and risk level
          </caption>
          <thead className="text-neutral-600">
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
                <tr key={cp.index} className="border-t border-neutral-100 align-top">
                  <td className="py-1 pr-2">
                    <button type="button" onClick={() => onShowCheckpoint(route.id, cp.index)}
                      aria-label={`Show mile ${mile} on the map`}
                      className="min-h-7 min-w-8 rounded px-1 text-left font-semibold text-ink underline decoration-neutral-400
                        underline-offset-2 hover:bg-neutral-100 focus-ring">
                      {mile}
                    </button>
                  </td>
                  <td className="py-2 pr-2">{formatTripTime(cp.eta, timeZone)}</td>
                  <td className="py-2 pr-2">{describeWeather(cp.weather)}</td>
                  <td className="py-1.5">
                    <RiskBadge level={cp.risk_level} />
                    {cp.risk_reasons.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-xs text-neutral-600">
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

"use client";

import type { PlanResponse } from "../api/types";
import { formatDuration, formatMiles } from "../lib/format";
import { outlookFrom, type Outlook, type RouteTrack, type TruckState } from "../lib/playback";
import { RISK_LABEL, RISK_TINT } from "../lib/risk";
import { formatTripTime, type TripZone } from "../lib/tripTime";

interface Props {
  plan: PlanResponse;
  track: RouteTrack;
  truck: TruckState;
  zone: TripZone;
}

/** Conditions where the truck is at the moment shown on the timeline, and what comes next. */
export function TruckPanel({ plan, track, truck, zone }: Props) {
  const { weather, risk_level: level, risk_reasons: reasons, mile: readingMile } = truck.checkpoint;
  const { route } = track;
  const tint = RISK_TINT[level];
  const clock = formatTripTime(track.departureMs + truck.hour * 3_600_000, zone.id);
  const arrival = formatTripTime(track.departureMs + track.arrivalHour * 3_600_000, zone.id);

  return (
    <section aria-labelledby="truck-heading" className="grid gap-x-5 gap-y-4 p-4 md:max-xl:grid-cols-[1.1fr_1fr_1.1fr] xl:p-5">
      <div>
        <h2 id="truck-heading" className="text-sm font-medium text-neutral-600">At the truck</h2>
        <p className="mt-0.5 text-xl font-bold tracking-tight text-ink tabular-nums">
          {truck.arrived
            ? `Arrived in ${plan.destination.name}`
            : `Mile ${Math.round(truck.mile).toLocaleString("en-US")} of ${Math.round(route.distance_miles).toLocaleString("en-US")}`}
        </p>
        <p className="text-sm text-neutral-600 tabular-nums">
          {route.name} · {truck.arrived ? `${arrival}, weather on arrival` : clock}
        </p>
      </div>

      <div style={{ background: tint.background, color: tint.text }} className="rounded-xl p-4 md:max-xl:row-span-2 transition-colors duration-300 motion-reduce:transition-none">
          <p className="text-2xl font-bold leading-tight tracking-tight">
            {RISK_LABEL[level]}{level === "no_travel" ? "" : " risk"}
          </p>
          {reasons.length > 0 ? (
            <ul className="mt-1 text-sm leading-snug">{reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
          ) : (
            <p className="mt-1 text-sm leading-snug">Wind, rain and snow are all in the Low range.</p>
          )}
        </div>

        <dl className="grid grid-cols-3 gap-2">
          <Reading label="Wind" value={Math.round(weather.wind_mph).toString()} unit="mph" />
          <Reading label="Rain" value={formatAmount(weather.rain_in_hr)} unit="in/hr" />
          <Reading label="Snow" value={formatAmount(weather.snow_in_hr)} unit="in/hr" />
        </dl>

      <div className="border-neutral-200 max-md:border-t max-md:pt-4 xl:border-t xl:pt-4">
        <h3 className="text-sm font-medium text-neutral-600">Ahead</h3>
        <p className="mt-0.5 text-base font-semibold leading-snug text-ink tabular-nums">
          {describeOutlook(outlookFrom(track, truck))}
        </p>
      </div>

      <p className="text-xs leading-relaxed text-neutral-600 md:max-xl:col-start-3">
        {weather.summary}{weather.temperature_f === null ? "" : `, ${Math.round(weather.temperature_f)}°F`}.
        Forecast for the checkpoint at mile {Math.round(readingMile).toLocaleString("en-US")}, at the hour the truck gets there.
      </p>
    </section>
  );
}

function Reading({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="rounded-xl bg-neutral-100 p-3">
      <dt className="text-xs font-medium text-neutral-600">{label}</dt>
      <dd className="mt-0.5">
        <span className="block text-xl font-bold leading-tight tracking-tight text-ink tabular-nums">{value}</span>
        <span className="block text-xs text-neutral-600">{unit}</span>
      </dd>
    </div>
  );
}

/** Two decimals, because the Moderate rain threshold is 0.10 in/hr; plain "0" when dry. */
function formatAmount(value: number): string {
  if (value === 0) return "0";
  return value < 0.005 ? "<0.01" : value.toFixed(2);
}

function describeOutlook(outlook: Outlook): string {
  switch (outlook.kind) {
    case "arrived":
      return "Trip complete. Move the slider to see the weather at any other hour.";
    case "clear":
      return "Low risk all the way to the destination.";
    case "hazard": {
      const what = `${RISK_LABEL[outlook.level]}${outlook.level === "no_travel" ? " conditions" : " risk"}`;
      const why = outlook.checkpoint.risk_reasons.map((reason) => reason.replace(/:[^:]*$/, "")).join(", ");
      return `${what} in ${formatMiles(outlook.miles)}, about ${formatDuration(outlook.minutes)} from now${why ? ` (${why})` : ""}.`;
    }
    case "easing":
      return `${RISK_LABEL[outlook.from]}${outlook.from === "no_travel" ? " conditions" : " risk"} for another ${formatMiles(outlook.miles)} (about ${formatDuration(outlook.minutes)}), then ${RISK_LABEL[outlook.to]}.`;
    case "until-arrival":
      return `${RISK_LABEL[outlook.level]}${outlook.level === "no_travel" ? " conditions" : " risk"} continues to the destination.`;
  }
}

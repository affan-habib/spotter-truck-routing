"use client";

import type { PlanResponse, RiskLevel, Weather } from "../api/types";
import { formatDuration, formatMiles } from "../lib/format";
import { outlookFrom, type Outlook, type RouteTrack, type TruckState } from "../lib/playback";
import { RISK_LABEL, RISK_TINT } from "../lib/risk";
import { formatTripTime, type TripZone } from "../lib/tripTime";
import { compassName, isNight } from "../lib/weatherScene";
import { WeatherScene } from "./WeatherScene";

interface Props {
  plan: PlanResponse;
  track: RouteTrack;
  truck: TruckState;
  zone: TripZone;
  playing: boolean;
}

/** The checkpoint the truck is at: its weather as a moving picture and one sentence, and what comes next. */
export function TruckPanel({ plan, track, truck, zone, playing }: Props) {
  const { checkpoint, arrived } = truck;
  const { weather, risk_level: level, risk_reasons: reasons } = checkpoint;
  const tint = RISK_TINT[level];
  const place = arrived ? `Arrived in ${plan.destination.name}` : `Checkpoint ${checkpoint.index + 1} of ${track.route.checkpoints.length}`;

  return (
    <section aria-labelledby="truck-heading" className="p-4 md:max-lg:grid md:max-lg:grid-cols-2 md:max-lg:gap-x-5 lg:shrink-0 xl:p-5">
      <div className="mb-3 md:max-lg:col-span-2">
        <h2 id="truck-heading" className="text-lg font-semibold tracking-tight text-ink">Current checkpoint</h2>
        <p className="text-sm text-neutral-600 tabular-nums">{place}</p>
        <p className="text-sm text-neutral-600 tabular-nums">
          {formatTripTime(checkpoint.eta, zone.id)}, mile {Math.round(checkpoint.mile).toLocaleString("en-US")}
        </p>
      </div>

      <div style={{ background: tint.background, color: tint.text }}
        className="overflow-hidden rounded-xl transition-colors duration-300 motion-reduce:transition-none">
        <WeatherScene weather={weather} night={isNight(Date.parse(checkpoint.eta), checkpoint.lat, checkpoint.lng)}
          facing={truck.facing} playing={playing && !arrived} />
        <div className="space-y-1 px-4 py-3 text-sm">
          <p className="text-base font-semibold leading-snug">{describeConditions(weather, level)}</p>
          <p>{describeDetails(weather)}</p>
          {reasons.length > 0 && <ul>{reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
        </div>
      </div>

      <div className="mt-4 text-sm md:max-lg:mt-0">
        <h3 className="text-neutral-600">Ahead</h3>
        <p className="leading-snug text-ink tabular-nums">{describeOutlook(outlookFrom(track, truck))}</p>
      </div>
    </section>
  );
}

/** "Light snow, 25 mph wind, moderate risk". */
function describeConditions({ summary, wind_mph }: Weather, level: RiskLevel): string {
  const risk = RISK_LABEL[level].toLowerCase();
  return `${summary}, ${Math.round(wind_mph)} mph wind, ${level === "no_travel" ? risk : `${risk} risk`}`;
}

/** "24°F, wind from the northwest", with whatever of it is known. */
function describeDetails({ temperature_f, wind_from_degrees, wind_mph }: Weather): string {
  const parts = [];
  if (temperature_f !== null) parts.push(`${Math.round(temperature_f)}°F`);
  if (wind_from_degrees != null && wind_mph >= 1) parts.push(`wind from the ${compassName(wind_from_degrees)}`);
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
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

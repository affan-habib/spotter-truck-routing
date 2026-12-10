import { RISK_LEVELS, type RiskLevel, type RouteOption } from "../api/types";
import { formatDuration, formatMiles, formatStretch } from "./format";
import { RISK_LABEL } from "./risk";
import type { Stretch } from "./playback";

/** The levels whose miles the ranking compares, in its order (ADR-0007). */
const RANKED_LEVELS = ["no_travel", "severe", "high"] as const;

const milesAt = (route: RouteOption, level: RiskLevel) => Math.round(route.summary.miles_by_level[level] * 10) / 10;

/**
 * Why the first-ranked route is recommended, in terms a driver can weigh. The ranking compares
 * it with the runner-up; a driver wants to know what it gains over the fastest route and what
 * that costs in time, so that is the comparison made here.
 */
export function explainRecommendation(routes: RouteOption[], recommendedId: string): string {
  const best = routes.find((route) => route.id === recommendedId);
  if (!best) return "";
  if (routes.length === 1) return `${best.name} is the only route found.`;

  const fastest = routes.reduce((a, b) => (b.duration_minutes < a.duration_minutes ? b : a));
  const extra = best.duration_minutes - fastest.duration_minutes;
  if (extra <= 0) {
    return `${best.name} is the fastest route, and no other route has less weather risk.`;
  }
  const cost = `takes ${formatDuration(extra)} longer`;

  for (const level of RANKED_LEVELS) {
    const own = milesAt(best, level);
    const other = milesAt(fastest, level);
    if (own === other) continue;
    const risk = `${RISK_LABEL[level]}${level === "no_travel" ? " conditions" : " risk"}`;
    if (own === 0) return `${best.name} avoids ${formatStretch(other)} of ${risk} on ${fastest.name}. It ${cost}.`;
    const [a, b] = distinctMiles(own, other);
    return `${best.name} has ${a} of ${risk}, compared with ${b} on ${fastest.name}. It ${cost}.`;
  }
  return (
    `${best.name} has the lower average risk: ${best.summary.average_risk.toFixed(2)}, compared with ` +
    `${fastest.summary.average_risk.toFixed(2)} on ${fastest.name} (0 is Low, 4 is No Travel). It ${cost}.`
  );
}

/** Whole miles, unless rounding would make the two numbers look equal. */
function distinctMiles(a: number, b: number): [string, string] {
  if (Math.round(a) !== Math.round(b) && a >= 1 && b >= 1) return [formatMiles(a), formatMiles(b)];
  return [`${a.toFixed(1)} mi`, `${b.toFixed(1)} mi`];
}

/** One line for a route card: its worst weather and where that starts. */
export function describeWorst(route: RouteOption, stretches: Stretch[]): string {
  const worst = [...RISK_LEVELS].reverse().find((level) => route.summary.miles_by_level[level] > 0) ?? "low";
  if (worst === "low") return "Low risk the whole way";
  const first = stretches.find((stretch) => stretch.level === worst);
  const where = first ? (first.startMile < 1 ? " from the start" : ` from mile ${Math.round(first.startMile).toLocaleString("en-US")}`) : "";
  return `${formatStretch(route.summary.miles_by_level[worst])} of ${RISK_LABEL[worst]}${worst === "no_travel" ? " conditions" : " risk"}${where}`;
}

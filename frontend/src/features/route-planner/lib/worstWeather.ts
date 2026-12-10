import { RISK_LEVELS, type RouteOption } from "../api/types";
import { formatStretch } from "./format";
import type { Stretch } from "./playback";
import { RISK_LABEL } from "./risk";

/** One line for a route card: its worst weather and where that starts. */
export function describeWorst(route: RouteOption, stretches: Stretch[]): string {
  const worst = [...RISK_LEVELS].reverse().find((level) => route.summary.miles_by_level[level] > 0) ?? "low";
  if (worst === "low") return "Low risk the whole way";
  const first = stretches.find((stretch) => stretch.level === worst);
  const where = first ? (first.startMile < 1 ? " from the start" : ` from mile ${Math.round(first.startMile).toLocaleString("en-US")}`) : "";
  return `${formatStretch(route.summary.miles_by_level[worst])} of ${RISK_LABEL[worst]}${worst === "no_travel" ? " conditions" : " risk"}${where}`;
}

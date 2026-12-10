import type { Checkpoint, LatLng, RiskLevel, RouteOption } from "../api/types";
import { cumulativeMiles, pointAtMile } from "./geo";
import { RISK_SCORE, worseOf } from "./risk";

/**
 * Trip playback (ADR-0011): where the truck is, and what the weather is there, at any moment of
 * the trip. Everything comes from the plan's checkpoints, so nothing is fetched while playing.
 */

export const HOUR_MS = 3_600_000;
/** Miles either side of the truck used to tell which way it is facing, to smooth out bends. */
const FACING_MILES = 5;

/** The road between two consecutive checkpoints, rated like the route summary: the worse end. */
export interface Stretch {
  level: RiskLevel;
  startMile: number;
  endMile: number;
  /** Hours after departure. */
  startHour: number;
  endHour: number;
}

/** A route prepared for playback. Build it once per route. */
export interface RouteTrack {
  route: RouteOption;
  departureMs: number;
  /** Cumulative miles along the drawn line, scaled to the route's own distance. */
  cumulative: number[];
  /** Hours after departure at which the truck reaches each checkpoint. */
  etaHours: number[];
  arrivalHour: number;
  stretches: Stretch[];
}

export interface TruckState {
  hour: number;
  mile: number;
  position: LatLng;
  facing: "east" | "west";
  arrived: boolean;
  /** The checkpoint whose arrival time is closest; its reading is the weather at the truck. */
  checkpoint: Checkpoint;
}

export function buildTrack(route: RouteOption, departureTime: string): RouteTrack {
  const departureMs = Date.parse(departureTime);
  const line = cumulativeMiles(route.geometry);
  const drawn = line[line.length - 1];
  const last = route.checkpoints[route.checkpoints.length - 1];
  // The drawn line is simplified, so it is slightly shorter than the route.
  const scale = drawn > 0 ? last.mile / drawn : 1;
  const etaHours = route.checkpoints.map((cp) => (Date.parse(cp.eta) - departureMs) / HOUR_MS);
  return {
    route,
    departureMs,
    cumulative: line.map((mile) => mile * scale),
    etaHours,
    arrivalHour: etaHours[etaHours.length - 1],
    stretches: route.checkpoints.slice(1).map((cp, i) => ({
      level: worseOf(route.checkpoints[i].risk_level, cp.risk_level),
      startMile: route.checkpoints[i].mile,
      endMile: cp.mile,
      startHour: etaHours[i],
      endHour: etaHours[i + 1],
    })),
  };
}

/** The truck `hour` hours after departure. It stays at the destination once it has arrived. */
export function truckAt(track: RouteTrack, hour: number): TruckState {
  const { route, etaHours, cumulative, arrivalHour } = track;
  const { checkpoints, geometry } = route;
  const arrived = hour >= arrivalHour;

  let next = etaHours.findIndex((eta) => eta > hour);
  if (next === -1) next = checkpoints.length - 1;
  const previous = Math.max(0, next - 1);
  const span = etaHours[next] - etaHours[previous];
  const t = span > 0 ? Math.min(1, Math.max(0, (hour - etaHours[previous]) / span)) : 1;
  const mile = checkpoints[previous].mile + (checkpoints[next].mile - checkpoints[previous].mile) * t;

  const behind = pointAtMile(geometry, cumulative, mile - FACING_MILES);
  const ahead = pointAtMile(geometry, cumulative, mile + FACING_MILES);
  return {
    hour,
    mile,
    position: pointAtMile(geometry, cumulative, mile),
    facing: ahead[1] < behind[1] ? "west" : "east",
    arrived,
    checkpoint: checkpoints[arrived || t >= 0.5 ? next : previous],
  };
}

/**
 * The heatmap frame for a moment of the trip. Frame 0 is the clock hour that contains the
 * departure, so a trip that leaves at 9:30 reaches frame 1 after half an hour.
 */
export function heatmapFrame(departureMs: number, hour: number, frames: number): number {
  const intoHour = (departureMs % HOUR_MS) / HOUR_MS;
  return Math.max(0, Math.min(frames - 1, Math.floor(intoHour + hour)));
}

export type Outlook =
  | { kind: "arrived" }
  /** Nothing above the current level ahead, and the current level is Low. */
  | { kind: "clear" }
  /** Worse weather ahead. */
  | { kind: "hazard"; level: RiskLevel; checkpoint: Checkpoint; miles: number; minutes: number }
  /** The truck is in risky weather, and this is where it improves. */
  | { kind: "easing"; from: RiskLevel; to: RiskLevel; miles: number; minutes: number }
  /** The truck is in risky weather all the way to the destination. */
  | { kind: "until-arrival"; level: RiskLevel };

/**
 * What the driver meets next. High or worse comes first, because that is what can stop a truck;
 * Moderate is mentioned only when nothing worse is ahead.
 */
export function outlookFrom(track: RouteTrack, truck: TruckState): Outlook {
  if (truck.arrived) return { kind: "arrived" };
  const current = RISK_SCORE[truck.checkpoint.risk_level];
  const { checkpoints } = track.route;
  const ahead = checkpoints.slice(truck.checkpoint.index + 1);
  const distance = (cp: Checkpoint) => ({
    miles: Math.max(0, cp.mile - truck.mile),
    minutes: Math.max(0, (track.etaHours[cp.index] - truck.hour) * 60),
  });

  const worse =
    ahead.find((cp) => RISK_SCORE[cp.risk_level] > current && RISK_SCORE[cp.risk_level] >= RISK_SCORE.high) ??
    ahead.find((cp) => RISK_SCORE[cp.risk_level] > current);
  if (worse) return { kind: "hazard", level: worse.risk_level, checkpoint: worse, ...distance(worse) };
  if (current === 0) return { kind: "clear" };
  const better = ahead.find((cp) => RISK_SCORE[cp.risk_level] < current);
  if (better) {
    return { kind: "easing", from: truck.checkpoint.risk_level, to: better.risk_level, ...distance(better) };
  }
  return { kind: "until-arrival", level: truck.checkpoint.risk_level };
}

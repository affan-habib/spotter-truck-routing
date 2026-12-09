import type { LatLng, RiskLevel, RouteOption } from "../api/types";
import { cumulativeMiles, pointAtMile } from "./geo";
import { worseOf } from "./risk";

export interface RiskSegment {
  level: RiskLevel;
  points: LatLng[];
}

/**
 * Splits a route's geometry at its checkpoints. Each piece takes the worse risk of its two
 * end checkpoints — the same convention the route summary uses for miles by level.
 * Adjacent pieces with the same level are merged to keep the number of map layers small.
 */
export function riskSegments(route: RouteOption): RiskSegment[] {
  const { geometry, checkpoints } = route;
  if (checkpoints.length < 2 || geometry.length < 2) {
    return [{ level: checkpoints[0]?.risk_level ?? "low", points: geometry }];
  }
  const cumulative = cumulativeMiles(geometry);
  // Backend miles may be rounded; scale to the geometry's own length.
  const scale = cumulative[cumulative.length - 1] / (checkpoints[checkpoints.length - 1].mile || 1);

  const segments: RiskSegment[] = [];
  let vertex = 1;
  for (let i = 1; i < checkpoints.length; i++) {
    const startMile = checkpoints[i - 1].mile * scale;
    const endMile = checkpoints[i].mile * scale;
    const level = worseOf(checkpoints[i - 1].risk_level, checkpoints[i].risk_level);
    const points: LatLng[] = [pointAtMile(geometry, cumulative, startMile)];
    while (vertex < geometry.length - 1 && cumulative[vertex] < endMile) {
      points.push(geometry[vertex]);
      vertex++;
    }
    points.push(pointAtMile(geometry, cumulative, endMile));

    const last = segments[segments.length - 1];
    if (last && last.level === level) last.points.push(...points.slice(1));
    else segments.push({ level, points });
  }
  return segments;
}

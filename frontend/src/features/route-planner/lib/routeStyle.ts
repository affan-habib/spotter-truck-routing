import type { LatLng, RouteOption } from "../api/types";
import { cumulativeMiles, haversineMiles, pointAtMile } from "./geo";

/**
 * One colour per route, used for its letter, its card and its line while it is not selected.
 * They stay clear of the risk ramp (green, yellow, orange, red, purple), so a route's colour is
 * never mistaken for a risk level, and they differ in lightness as well as hue.
 */
const ROUTE_COLORS = ["#2563eb", "#78350f", "#0e7490"];

/** "A" for "Route A". */
export function routeLetter(route: RouteOption): string {
  return route.id.toUpperCase();
}

export function routeColor(route: RouteOption): string {
  const index = route.id.toLowerCase().charCodeAt(0) - "a".charCodeAt(0);
  return ROUTE_COLORS[index] ?? "#475569";
}

const SAMPLES = 24;

/**
 * Where to put each route's label: the point in the middle 70 % of the route that is farthest
 * from every other route, so labels sit where the lines are apart.
 */
export function labelPoints(routes: RouteOption[]): Map<string, LatLng> {
  const sampled = routes.map((route) => {
    const cumulative = cumulativeMiles(route.geometry);
    const total = cumulative[cumulative.length - 1];
    return Array.from({ length: SAMPLES + 1 }, (_, i) =>
      pointAtMile(route.geometry, cumulative, total * (0.15 + (0.7 * i) / SAMPLES)),
    );
  });
  return new Map(
    routes.map((route, r) => {
      const others = sampled.filter((_, i) => i !== r).flat();
      if (others.length === 0) return [route.id, sampled[r][SAMPLES / 2]];
      const clearance = (point: LatLng) => Math.min(...others.map((other) => haversineMiles(point, other)));
      const best = sampled[r].reduce(
        (top, point) => {
          const distance = clearance(point);
          return distance > top.distance ? { point, distance } : top;
        },
        { point: sampled[r][SAMPLES / 2], distance: -1 },
      );
      return [route.id, best.point];
    }),
  );
}

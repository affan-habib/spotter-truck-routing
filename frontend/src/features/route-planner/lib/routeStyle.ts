import type { LatLng, RouteOption } from "../api/types";
import { cumulativeMiles, haversineMiles, pointAtMile } from "./geo";

/**
 * One colour per route, used for its card, its map label and its line while it is not selected.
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

/** A label's size on screen with a little air around it, and how far above its line it sits when selected. */
const LABEL_WIDTH = 96;
const LABEL_HEIGHT = 36;
const SELECTED_LIFT = 36; // matches .route-label-selected in globals.css

/**
 * Where to put each route's label: the point in the middle 70 % of the route that is farthest
 * from every other route, so labels sit where the lines are apart. Points where the label would
 * cover one already placed are used only when the route has no others. The selected route's label
 * is placed first. `toPixels` projects a point to screen pixels at the map's current zoom.
 */
export function labelPoints(
  routes: RouteOption[],
  selectedId: string | null,
  toPixels: (point: LatLng) => { x: number; y: number },
): Map<string, LatLng> {
  const sampled = new Map(
    routes.map((route) => {
      const cumulative = cumulativeMiles(route.geometry);
      const total = cumulative[cumulative.length - 1];
      const points = Array.from({ length: SAMPLES + 1 }, (_, i) =>
        pointAtMile(route.geometry, cumulative, total * (0.15 + (0.7 * i) / SAMPLES)),
      );
      return [route.id, points] as const;
    }),
  );
  const labelCentre = (id: string, point: LatLng) => {
    const { x, y } = toPixels(point);
    return { x, y: id === selectedId ? y - SELECTED_LIFT : y };
  };

  const placed = new Map<string, LatLng>();
  const selectedFirst = [...routes].sort((a, b) => Number(b.id === selectedId) - Number(a.id === selectedId));
  for (const { id } of selectedFirst) {
    const points = sampled.get(id)!;
    const others = routes.filter((other) => other.id !== id).flatMap((other) => sampled.get(other.id)!);
    const labels = [...placed].map(([otherId, point]) => labelCentre(otherId, point));
    let best = { point: points[SAMPLES / 2], room: -1, clearance: -1 };
    for (const point of others.length > 0 ? points : []) {
      const centre = labelCentre(id, point);
      // 1 when the label covers no other label, less the more it does.
      const room = Math.min(
        1,
        ...labels.map((label) =>
          Math.max(Math.abs(centre.x - label.x) / LABEL_WIDTH, Math.abs(centre.y - label.y) / LABEL_HEIGHT),
        ),
      );
      const clearance = Math.min(...others.map((other) => haversineMiles(point, other)));
      if (room > best.room || (room === best.room && clearance > best.clearance)) best = { point, room, clearance };
    }
    placed.set(id, best.point);
  }
  return placed;
}

import type { RouteOption } from "../api/types";
import { routeColor, routeLetter } from "../lib/routeStyle";

/** The route's letter in its colour, as on its map label. Decorative: the name is always nearby. */
export function RouteChip({ route }: { route: RouteOption }) {
  return (
    <span aria-hidden style={{ background: routeColor(route) }}
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-sm font-bold text-white">
      {routeLetter(route)}
    </span>
  );
}

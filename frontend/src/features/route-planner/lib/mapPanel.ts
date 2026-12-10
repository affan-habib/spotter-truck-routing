import { isCompactLayout } from "./layout";
import { scrollBehavior } from "./motion";

/** The id of the Leaflet container, which takes keyboard focus. */
export const MAP_ID = "route-map";
/** The id of the section around it, with the map controls and the playback bar. */
export const MAP_PANEL_ID = "map-panel";

export function focusMap() {
  document.getElementById(MAP_ID)?.focus({ preventScroll: true });
}

/** Brings the map into view on small screens, where it is one part of a scrolling page. */
export function scrollToMap() {
  if (!isCompactLayout()) return;
  document.getElementById(MAP_PANEL_ID)?.scrollIntoView({ block: "start", behavior: scrollBehavior() });
}

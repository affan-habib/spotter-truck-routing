"use client";

import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import { Marker, Tooltip, useMap } from "react-leaflet";
import type { LatLng, Place, RiskLevel, RouteOption } from "../api/types";
import { RISK_COLOR } from "../lib/risk";
import { routeColor } from "../lib/routeStyle";

// Markers made of HTML. They are decorative for assistive technology: the route list, the route
// picker and the "Current checkpoint" panel carry the same information and the same actions.

const TRUCK_SVG = `
<svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
  <path d="M1.5 6.5h12.5v9.5H1.5z" fill="#0b0f17"/>
  <path d="M15 9.5h3.6l3.4 3.4v3.1H15z" fill="#0b0f17"/>
  <circle cx="6" cy="17" r="2.2" fill="#0b0f17" stroke="#fff" stroke-width="1.4"/>
  <circle cx="17.8" cy="17" r="2.2" fill="#0b0f17" stroke="#fff" stroke-width="1.4"/>
</svg>`;

/** Drawn pointing north, outside the truck's circle; turned to the way the wind blows. */
const WIND_SVG = `
<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
  <path d="M12 2l8 9h-5v11H9V11H4z" fill="#0369a1" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
</svg>`;

/** An icon whose content is centred on its point. */
function htmlIcon(content: HTMLElement, className: string) {
  const root = document.createElement("div");
  root.className = className;
  root.setAttribute("aria-hidden", "true");
  root.append(content);
  return L.divIcon({ html: root, className: "map-html-icon", iconSize: [0, 0] });
}

export interface TruckOnMap {
  position: LatLng;
  facing: "east" | "west";
  level: RiskLevel;
  /** Where the wind comes from, in degrees, or null when there is no wind worth showing. */
  windFrom: number | null;
}

/**
 * The truck. It is moved directly on the Leaflet marker, up to 60 times a second while playing.
 * While `follow` is on, the map pans with it, unless the viewer has moved the map away from it.
 */
export function TruckMarker({ truck, follow }: { truck: TruckOnMap; follow: boolean }) {
  const map = useMap();
  const markerRef = useRef<{ marker: L.Marker; badge: HTMLElement; icon: HTMLElement; wind: HTMLElement } | null>(null);

  useEffect(() => {
    const badge = document.createElement("div");
    const icon = document.createElement("span");
    icon.innerHTML = TRUCK_SVG; // a constant, never data
    badge.className = "truck-badge";
    const wind = document.createElement("div");
    wind.className = "truck-wind";
    wind.innerHTML = WIND_SVG;
    badge.append(icon, wind);
    const marker = L.marker([0, 0], {
      icon: htmlIcon(badge, "truck-marker"),
      interactive: false,
      keyboard: false,
      zIndexOffset: 1000,
    });
    markerRef.current = { marker, badge, icon, wind };
    return () => {
      marker.remove();
      markerRef.current = null;
    };
  }, [map]);

  const [lat, lng] = truck.position;
  const { level, facing, windFrom } = truck;
  useEffect(() => {
    const current = markerRef.current;
    if (!current) return;
    const { marker, badge, icon, wind } = current;
    const wasInView = map.hasLayer(marker) && map.getBounds().contains(marker.getLatLng());
    marker.setLatLng([lat, lng]);
    if (!map.hasLayer(marker)) marker.addTo(map);
    badge.style.borderColor = RISK_COLOR[level];
    icon.style.transform = facing === "west" ? "scaleX(-1)" : "";
    wind.hidden = windFrom === null;
    if (windFrom !== null) wind.style.transform = `rotate(${windFrom + 180}deg)`;
    if (follow && wasInView) map.panInside([lat, lng], { padding: [48, 48], animate: false });
  }, [map, lat, lng, level, facing, windFrom, follow]);

  return null;
}

/** A circle for the origin and a square for the destination, as in the trip summary. */
export function EndpointMarker({ kind, place }: { kind: "origin" | "destination"; place: Place }) {
  const icon = useMemo(() => htmlIcon(document.createElement("span"), `endpoint endpoint-${kind}`), [kind]);
  return (
    <Marker position={[place.lat, place.lng]} icon={icon} keyboard={false} zIndexOffset={-500}>
      <Tooltip direction="top" offset={[0, -10]}>{kind === "origin" ? "Origin" : "Destination"}: {place.name}</Tooltip>
    </Marker>
  );
}

/** The route's name on its line, with a dot in the route's colour. Clicking it selects the route. */
export function RouteLabel({ route, position, selected, onSelect }: {
  route: RouteOption; position: LatLng; selected: boolean; onSelect: (id: string) => void;
}) {
  const icon = useMemo(() => {
    const label = document.createElement("div");
    label.className = "route-label-pill";
    const dot = document.createElement("i");
    dot.style.background = routeColor(route);
    label.append(dot, route.name);
    return htmlIcon(label, selected ? "route-label route-label-selected" : "route-label");
  }, [route, selected]);
  const handlers = useMemo(() => ({ click: () => onSelect(route.id) }), [onSelect, route.id]);
  return <Marker position={position} icon={icon} eventHandlers={handlers} keyboard={false} zIndexOffset={selected ? 500 : 0} />;
}

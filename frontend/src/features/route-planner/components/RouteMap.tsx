"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { memo, useEffect, useId, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents, ZoomControl } from "react-leaflet";
import type { Checkpoint, LatLng, PlanResponse, RouteOption } from "../api/types";
import { formatDuration, formatMiles } from "../lib/format";
import { MAP_ID } from "../lib/mapPanel";
import { prefersReducedMotion } from "../lib/motion";
import { RISK_COLOR, RISK_LABEL } from "../lib/risk";
import { labelPoints, routeColor } from "../lib/routeStyle";
import { riskSegments } from "../lib/segments";
import { formatTripTime } from "../lib/tripTime";
import { EndpointMarker, RouteLabel, TruckMarker, type TruckOnMap } from "./MapMarkers";
import { RiskBadge } from "./RiskBadge";
import { WeatherHeatmapLayer } from "./WeatherHeatmapLayer";

const US_CENTER: [number, number] = [39.5, -98.35];
const MAX_ZOOM = 15;
const FLY_SECONDS = 0.8;

// OpenStreetMap's own tiles suit development and low-traffic demos only (see
// docs/design/third-party-services.md); production sets a keyed provider through these vars.
const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export type MapViewRequest =
  | { kind: "fit-routes"; nonce: number }
  | { kind: "show-point"; point: LatLng; nonce: number };

interface Props {
  plan: PlanResponse | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** The heatmap frame to show: the hour the truck is in. */
  heatmapFrame: number;
  showHeatmap: boolean;
  truck: TruckOnMap | null;
  /** Keep the truck in view, while the trip is playing. */
  followTruck: boolean;
  timeZone: string;
  viewRequest: MapViewRequest | null;
  /** Whether the map still shows all the routes, after each move. Must keep its identity. */
  onRoutesInViewChange: (inView: boolean) => void;
}

/** Client-only (Leaflet reads `window` on import); loaded through next/dynamic with ssr: false. */
export default function RouteMap({
  plan, selectedId, onSelect, heatmapFrame, showHeatmap, truck, followTruck, timeZone, viewRequest, onRoutesInViewChange,
}: Props) {
  const instructionsId = useId();
  // One canvas renderer per map. Extra padding keeps routes drawn while panning; tolerance
  // widens the tap target around thin lines on touch screens.
  const [renderer] = useState(() => L.canvas({ padding: 0.5, tolerance: 8 }));

  return (
    <>
      <p id={instructionsId} className="sr-only">
        Use the arrow keys to pan and the plus and minus keys to zoom. Every route and checkpoint
        shown on the map is also listed in the trip planner.
      </p>
      <MapContainer
        center={US_CENTER}
        zoom={4}
        minZoom={3}
        maxZoom={MAX_ZOOM}
        zoomSnap={0.25}
        zoomDelta={0.5}
        wheelPxPerZoomLevel={120}
        renderer={renderer}
        zoomControl={false}
        className="h-full w-full"
      >
        <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} keepBuffer={4} updateWhenZooming={false} />
        <ZoomControl position="bottomright" />
        <MapAccessibility instructionsId={instructionsId} />
        <InvalidateOnResize />
        {plan && (
          <>
            <WeatherHeatmapLayer heatmap={plan.heatmap} frame={heatmapFrame} visible={showHeatmap} />
            <RouteLayers plan={plan} selectedId={selectedId} onSelect={onSelect} timeZone={timeZone} />
            {truck && <TruckMarker truck={truck} follow={followTruck} />}
            <ViewController plan={plan} request={viewRequest} onRoutesInViewChange={onRoutesInViewChange} />
          </>
        )}
      </MapContainer>
    </>
  );
}

/** Leaflet makes the container focusable but gives it no name or role. */
function MapAccessibility({ instructionsId }: { instructionsId: string }) {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    el.setAttribute("role", "region");
    el.setAttribute("aria-roledescription", "map");
    el.setAttribute("aria-label", "Route map");
    el.setAttribute("aria-describedby", instructionsId);
    el.id = MAP_ID;
  }, [map, instructionsId]);
  return null;
}

/** Keeps Leaflet's size in sync when the layout (not the window) changes the container size. */
function InvalidateOnResize() {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

/**
 * Moves the view: flies to the routes when a plan arrives, and handles explicit requests ("fit
 * routes", or a point the map has to show, which keeps the zoom). `request` always belongs to
 * the current plan: the planner drops requests made for an earlier one.
 */
function ViewController({ plan, request, onRoutesInViewChange }: {
  plan: PlanResponse; request: MapViewRequest | null; onRoutesInViewChange: (inView: boolean) => void;
}) {
  const map = useMap();

  useEffect(() => {
    // The flight to a new plan's routes ends with a move, so until then they count as in view.
    onRoutesInViewChange(true);
    const landsAt = Date.now() + FLY_SECONDS * 1000;
    const report = () => {
      const inView = showsRoutes(map, plan);
      if (inView || Date.now() >= landsAt) onRoutesInViewChange(inView);
    };
    map.on("moveend", report);
    return () => {
      map.off("moveend", report);
    };
  }, [map, plan, onRoutesInViewChange]);

  useEffect(() => {
    fitRoutes(map, plan);
  }, [map, plan]);

  useEffect(() => {
    if (request?.kind === "fit-routes") fitRoutes(map, plan);
    if (request?.kind === "show-point" && !map.getBounds().contains(request.point)) {
      map.panTo(request.point, { animate: !prefersReducedMotion() });
    }
  }, [map, plan, request]);

  return null;
}

// Room for the controls along the top edge and for route labels that reach past the lines.
const FIT_PADDING = { top: 72, side: 44, bottom: 36 };

const FIT_OPTIONS: L.FitBoundsOptions = {
  paddingTopLeft: [FIT_PADDING.side, FIT_PADDING.top],
  paddingBottomRight: [FIT_PADDING.side, FIT_PADDING.bottom],
  maxZoom: 10,
};

const routesBounds = (plan: PlanResponse) => L.latLngBounds(plan.routes.flatMap((r) => r.geometry));

function fitRoutes(map: L.Map, plan: PlanResponse) {
  const bounds = routesBounds(plan);
  if (!bounds.isValid()) return;
  // A new plan also changes the layout around the map; use its size as it is now.
  map.invalidateSize({ animate: false });
  if (prefersReducedMotion()) map.fitBounds(bounds, { ...FIT_OPTIONS, animate: false });
  else map.flyToBounds(bounds, { ...FIT_OPTIONS, duration: FLY_SECONDS });
}

/** Whether all the routes are on screen, at close to the size that fitting them gives. */
function showsRoutes(map: L.Map, plan: PlanResponse): boolean {
  const bounds = routesBounds(plan);
  if (!bounds.isValid()) return true;
  const padding = L.point(2 * FIT_PADDING.side, FIT_PADDING.top + FIT_PADDING.bottom);
  const fittedZoom = Math.min(FIT_OPTIONS.maxZoom ?? MAX_ZOOM, map.getBoundsZoom(bounds, false, padding));
  return map.getBounds().contains(bounds) && map.getZoom() > fittedZoom - 1;
}

/** Memoised, so playback (which only moves the truck and the heatmap) skips this subtree. */
const RouteLayers = memo(function RouteLayers({ plan, selectedId, onSelect, timeZone }: {
  plan: PlanResponse; selectedId: string | null; onSelect: (id: string) => void; timeZone: string;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const labels = useMemo(
    () => labelPoints(plan.routes, selectedId, (point) => map.project(point, zoom)),
    [map, plan, selectedId, zoom],
  );
  // Layers are drawn in the order they are added. The key includes the selection, so a change
  // adds both affected routes again and the selected one, which is last, ends up on top.
  const ordered = [...plan.routes].sort((a, b) => Number(a.id === selectedId) - Number(b.id === selectedId));
  return (
    <>
      {ordered.map((route) => {
        const selected = route.id === selectedId;
        return (
          <RouteLayer key={`${route.id}-${selected}`} route={route} selected={selected} timeZone={timeZone}
            recommended={route.id === plan.recommended_route_id} onSelect={onSelect} />
        );
      })}
      <EndpointMarker kind="origin" place={plan.origin} />
      <EndpointMarker kind="destination" place={plan.destination} />
      {ordered.map((route) => (
        <RouteLabel key={route.id} route={route} position={labels.get(route.id) ?? route.geometry[0]}
          selected={route.id === selectedId} onSelect={onSelect} />
      ))}
    </>
  );
});

/**
 * The selected route is wide, outlined in black and coloured by risk. The others are thinner
 * lines in their own route colour, with the checkpoints above Low risk marked along them.
 */
function RouteLayer({ route, selected, recommended, onSelect, timeZone }: {
  route: RouteOption; selected: boolean; recommended: boolean; onSelect: (id: string) => void; timeZone: string;
}) {
  const segments = useMemo(() => riskSegments(route), [route]);
  // A dot every 25 miles would hide a thin line, so the other routes only show where risk is.
  const checkpoints = selected ? route.checkpoints : route.checkpoints.filter((cp) => cp.risk_level !== "low");
  const handlers = useMemo(() => ({ click: () => onSelect(route.id) }), [onSelect, route.id]);
  const summary = (
    <Tooltip sticky>
      <strong>{route.name}</strong>{recommended ? " (recommended)" : ""}<br />
      {formatMiles(route.distance_miles)} · {formatDuration(route.duration_minutes)}<br />
      Highest risk: {RISK_LABEL[route.summary.worst_level]}<br />
      Average risk: {route.summary.average_risk.toFixed(2)} of 4
    </Tooltip>
  );

  return (
    <>
      <Polyline positions={route.geometry} eventHandlers={handlers}
        pathOptions={selected ? { color: "#0b0f17", weight: 10, opacity: 1 } : { color: "#fff", weight: 7, opacity: 0.9 }}>
        {summary}
      </Polyline>
      {selected ? (
        segments.map((seg, i) => (
          <Polyline key={i} positions={seg.points} eventHandlers={handlers}
            pathOptions={{ color: RISK_COLOR[seg.level], weight: 5 }}>
            {summary}
          </Polyline>
        ))
      ) : (
        <Polyline positions={route.geometry} eventHandlers={handlers}
          pathOptions={{ color: routeColor(route), weight: 3.5 }}>
          {summary}
        </Polyline>
      )}
      {checkpoints.map((cp) => (
        <CircleMarker key={cp.index} center={[cp.lat, cp.lng]} radius={selected ? 4 : 3.5}
          pathOptions={{ color: "#fff", weight: 1.25, fillColor: RISK_COLOR[cp.risk_level], fillOpacity: 1 }}>
          <Popup>
            <CheckpointDetails cp={cp} routeName={route.name} timeZone={timeZone} />
          </Popup>
        </CircleMarker>
      ))}
    </>
  );
}

function CheckpointDetails({ cp, routeName, timeZone }: { cp: Checkpoint; routeName: string; timeZone: string }) {
  return (
    <div className="space-y-1 text-xs text-ink">
      <div className="font-semibold">{routeName}, mile {Math.round(cp.mile)}</div>
      <div>Arrives {formatTripTime(cp.eta, timeZone)}</div>
      <div>
        {cp.weather.summary}: wind {cp.weather.wind_mph} mph, rain {cp.weather.rain_in_hr} in/hr,
        snow {cp.weather.snow_in_hr} in/hr
      </div>
      <RiskBadge level={cp.risk_level} prefix="Risk" />
      {cp.risk_reasons.length > 0 && (
        <ul className="list-disc pl-4">{cp.risk_reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      )}
    </div>
  );
}

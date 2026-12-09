"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { memo, useEffect, useId, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { Checkpoint, PlanResponse, RouteOption } from "../api/types";
import { formatDuration, formatEta, formatMiles } from "../lib/format";
import { prefersReducedMotion } from "../lib/motion";
import { RISK_COLOR, RISK_LABEL } from "../lib/risk";
import { riskSegments } from "../lib/segments";
import { RiskBadge } from "./RiskBadge";
import { WeatherHeatmapLayer } from "./WeatherHeatmapLayer";

const US_CENTER: [number, number] = [39.5, -98.35];
const MAX_ZOOM = 15;
const FLY_SECONDS = 0.8;
const CHECKPOINT_ZOOM = 9;

// OpenStreetMap's own tiles suit development and low-traffic demos only (see
// docs/design/third-party-services.md); production sets a keyed provider through these vars.
const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export type MapViewRequest =
  | { kind: "fit-routes"; nonce: number }
  | { kind: "checkpoint"; routeId: string; index: number; nonce: number };

export interface MapInsets {
  /** Pixels covered by overlays at the top and bottom of the map, kept clear when fitting. */
  top: number;
  bottom: number;
}

interface Props {
  plan: PlanResponse | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  forecastHour: number;
  showHeatmap: boolean;
  viewRequest: MapViewRequest | null;
  /** Measures the overlays when the map fits the routes. */
  getInsets: () => MapInsets;
}

/** Client-only (Leaflet reads `window` on import); loaded through next/dynamic with ssr: false. */
export default function RouteMap({
  plan, selectedId, onSelect, forecastHour, showHeatmap, viewRequest, getInsets,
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
        className="h-full w-full"
      >
        <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} keepBuffer={4} updateWhenZooming={false} />
        <MapAccessibility instructionsId={instructionsId} />
        <InvalidateOnResize />
        {plan && (
          <>
            <WeatherHeatmapLayer heatmap={plan.heatmap} hour={forecastHour} visible={showHeatmap} />
            <RouteLayers plan={plan} selectedId={selectedId} onSelect={onSelect} />
            <ViewController plan={plan} request={viewRequest} getInsets={getInsets} />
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
    el.id = "route-map";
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
 * Moves the view: flies to the routes when a plan arrives, and handles explicit requests
 * ("fit routes", "show checkpoint"). `request` always belongs to the current plan (the planner
 * drops requests made for an earlier plan), so the focused popup can be derived from it.
 */
function ViewController({ plan, request, getInsets }: {
  plan: PlanResponse; request: MapViewRequest | null; getInsets: () => MapInsets;
}) {
  const map = useMap();

  useEffect(() => {
    fitRoutes(map, plan, getInsets());
  }, [map, plan, getInsets]);

  const focused = useMemo(
    () => (request?.kind === "checkpoint" ? findCheckpoint(plan, request.routeId, request.index) : null),
    [plan, request],
  );

  useEffect(() => {
    if (request?.kind === "fit-routes") fitRoutes(map, plan, getInsets());
  }, [map, plan, request, getInsets]);

  useEffect(() => {
    if (!focused) return;
    const { lat, lng } = focused.checkpoint;
    const zoom = Math.max(map.getZoom(), CHECKPOINT_ZOOM);
    if (prefersReducedMotion()) map.setView([lat, lng], zoom, { animate: false });
    else map.flyTo([lat, lng], zoom, { duration: FLY_SECONDS });
  }, [map, focused]);

  if (!focused || request?.kind !== "checkpoint") return null;
  // Keyed by request so asking for the same checkpoint again reopens a closed popup.
  return (
    <Popup key={request.nonce} position={[focused.checkpoint.lat, focused.checkpoint.lng]} autoPan={false}>
      <CheckpointDetails cp={focused.checkpoint} routeName={focused.routeName} />
    </Popup>
  );
}

function findCheckpoint(plan: PlanResponse, routeId: string, index: number) {
  const route = plan.routes.find((r) => r.id === routeId);
  const checkpoint = route?.checkpoints[index];
  return route && checkpoint ? { checkpoint, routeName: route.name } : null;
}

function fitRoutes(map: L.Map, plan: PlanResponse, insets: MapInsets) {
  const bounds = L.latLngBounds(plan.routes.flatMap((r) => r.geometry));
  if (!bounds.isValid()) return;
  const options: L.FitBoundsOptions = {
    paddingTopLeft: [24, insets.top + 16],
    paddingBottomRight: [24, insets.bottom + 16],
    maxZoom: 10,
  };
  if (prefersReducedMotion()) map.fitBounds(bounds, { ...options, animate: false });
  else map.flyToBounds(bounds, { ...options, duration: FLY_SECONDS });
}

/** Memoised so forecast-slider changes (which only affect the heatmap) skip this subtree. */
const RouteLayers = memo(function RouteLayers({
  plan, selectedId, onSelect,
}: { plan: PlanResponse; selectedId: string | null; onSelect: (id: string) => void }) {
  // Draw the selected route last so it sits on top.
  const ordered = [...plan.routes].sort((a, b) => Number(a.id === selectedId) - Number(b.id === selectedId));
  return (
    <>
      {ordered.map((route) => (
        <RouteLayer key={route.id} route={route} selected={route.id === selectedId}
          recommended={route.id === plan.recommended_route_id} onSelect={onSelect} />
      ))}
      <EndpointMarker lat={plan.origin.lat} lng={plan.origin.lng} label={`Origin: ${plan.origin.name}`} />
      <EndpointMarker lat={plan.destination.lat} lng={plan.destination.lng} label={`Destination: ${plan.destination.name}`} />
    </>
  );
});

function RouteLayer({ route, selected, recommended, onSelect }: {
  route: RouteOption; selected: boolean; recommended: boolean; onSelect: (id: string) => void;
}) {
  const segments = useMemo(() => riskSegments(route), [route]);
  const handlers = useMemo(() => ({ click: () => onSelect(route.id) }), [onSelect, route.id]);
  const summary = (
    <Tooltip sticky>
      <strong>{route.name}</strong>{recommended ? " (recommended)" : ""}<br />
      {formatMiles(route.distance_miles)} · {formatDuration(route.duration_minutes)}<br />
      Highest risk: {RISK_LABEL[route.summary.worst_level]}
    </Tooltip>
  );

  return (
    <>
      {/* The dark casing keeps risk colours legible over tiles and the heatmap. */}
      <Polyline positions={route.geometry} eventHandlers={handlers}
        pathOptions={{ color: selected ? "#0f172a" : "#475569", weight: selected ? 9 : 6, opacity: selected ? 0.9 : 0.4 }}>
        {summary}
      </Polyline>
      {segments.map((seg, i) => (
        <Polyline key={i} positions={seg.points} eventHandlers={handlers}
          pathOptions={{ color: RISK_COLOR[seg.level], weight: selected ? 5 : 3, opacity: selected ? 1 : 0.5 }}>
          {summary}
        </Polyline>
      ))}
      {route.checkpoints.map((cp) => (
        <CircleMarker key={cp.index} center={[cp.lat, cp.lng]} radius={selected ? 5 : 2.5}
          pathOptions={{ color: "#fff", weight: 1.5, fillColor: RISK_COLOR[cp.risk_level], fillOpacity: selected ? 1 : 0.5 }}>
          <Popup>
            <CheckpointDetails cp={cp} routeName={route.name} />
          </Popup>
        </CircleMarker>
      ))}
    </>
  );
}

function CheckpointDetails({ cp, routeName }: { cp: Checkpoint; routeName: string }) {
  return (
    <div className="space-y-1 text-xs text-slate-800">
      <div className="font-semibold">{routeName}, mile {Math.round(cp.mile)}</div>
      <div>Arrives {formatEta(cp.eta)}</div>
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

function EndpointMarker({ lat, lng, label }: { lat: number; lng: number; label: string }) {
  return (
    <CircleMarker center={[lat, lng]} radius={8}
      pathOptions={{ color: "#0f172a", weight: 3, fillColor: "#fff", fillOpacity: 1 }}>
      <Tooltip direction="top" offset={[0, -8]}>{label}</Tooltip>
    </CircleMarker>
  );
}

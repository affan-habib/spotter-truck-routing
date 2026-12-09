"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { memo, useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { Checkpoint, PlanResponse, RouteOption } from "../api/types";
import { formatDuration, formatEta, formatMiles } from "../lib/format";
import { RISK_COLOR, RISK_LABEL } from "../lib/risk";
import { riskSegments } from "../lib/segments";
import { HeatmapLayer } from "./HeatmapLayer";

const US_CENTER: [number, number] = [39.5, -98.35];

interface Props {
  plan: PlanResponse | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  forecastHour: number;
  showHeatmap: boolean;
}

/** Client-only (Leaflet reads `window` on import); loaded through next/dynamic with ssr: false. */
export default function RouteMap({ plan, selectedId, onSelect, forecastHour, showHeatmap }: Props) {
  return (
    <MapContainer center={US_CENTER} zoom={4} preferCanvas zoomControl className="h-full w-full"
      aria-label="Map of route options, checkpoints and weather">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {plan && (
        <>
          <FitToPlan plan={plan} />
          <HeatmapLayer heatmap={plan.heatmap} hour={forecastHour} visible={showHeatmap} />
          <RouteLayers plan={plan} selectedId={selectedId} onSelect={onSelect} />
        </>
      )}
    </MapContainer>
  );
}

function FitToPlan({ plan }: { plan: PlanResponse }) {
  const map = useMap();
  useEffect(() => {
    const bounds = L.latLngBounds(plan.routes.flatMap((r) => r.geometry));
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [40, 40] });
  }, [map, plan]);
  return null;
}

/** Memoized so forecast-slider changes (which only affect the heat layer) skip this subtree. */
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
      Worst risk: {RISK_LABEL[route.summary.worst_level]} · avg {route.summary.average_risk.toFixed(2)}
    </Tooltip>
  );

  return (
    <>
      {/* Casing gives the risk colours contrast against the tiles and heatmap. */}
      <Polyline positions={route.geometry} eventHandlers={handlers}
        pathOptions={{ color: selected ? "#0f172a" : "#475569", weight: selected ? 9 : 6, opacity: selected ? 0.9 : 0.45 }}>
        {summary}
      </Polyline>
      {segments.map((seg, i) => (
        <Polyline key={i} positions={seg.points} eventHandlers={handlers}
          pathOptions={{ color: RISK_COLOR[seg.level], weight: selected ? 5 : 3, opacity: selected ? 1 : 0.55 }}>
          {summary}
        </Polyline>
      ))}
      {route.checkpoints.map((cp) => (
        <CheckpointMarker key={cp.index} cp={cp} routeName={route.name} selected={selected} />
      ))}
    </>
  );
}

function CheckpointMarker({ cp, routeName, selected }: { cp: Checkpoint; routeName: string; selected: boolean }) {
  return (
    <CircleMarker center={[cp.lat, cp.lng]} radius={selected ? 5 : 2.5}
      pathOptions={{ color: "#fff", weight: 1.5, fillColor: RISK_COLOR[cp.risk_level], fillOpacity: selected ? 1 : 0.5 }}>
      <Popup>
        <div className="space-y-0.5 text-xs">
          <div className="font-semibold">{routeName} · mile {Math.round(cp.mile)}</div>
          <div>ETA {formatEta(cp.eta)}</div>
          <div>
            {cp.weather.summary}: wind {cp.weather.wind_mph} mph, rain {cp.weather.rain_in_hr} in/hr,
            snow {cp.weather.snow_in_hr} in/hr
          </div>
          <div className="font-semibold" style={{ color: RISK_COLOR[cp.risk_level] }}>
            Risk: {RISK_LABEL[cp.risk_level]}
          </div>
          {cp.risk_reasons.length > 0 && (
            <ul className="list-disc pl-4">{cp.risk_reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          )}
        </div>
      </Popup>
    </CircleMarker>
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

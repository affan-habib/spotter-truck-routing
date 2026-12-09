"use client";

import type { Layer } from "leaflet";
import { HeatLayer } from "leaflet.heat";
import { useEffect, useMemo, useRef } from "react";
import { useMap } from "react-leaflet";
import type { Heatmap } from "../api/types";
import { RISK_COLOR } from "../lib/risk";

const PANE = "weather-heat";
const GRADIENT = {
  0.15: RISK_COLOR.low,
  0.4: RISK_COLOR.moderate,
  0.6: RISK_COLOR.high,
  0.8: RISK_COLOR.severe,
  1: RISK_COLOR.no_travel,
};

type HeatPoint = [number, number, number];

interface Props {
  heatmap: Heatmap;
  hour: number;
  visible: boolean;
}

/**
 * One heat layer per plan. Moving the slider only swaps the point array (`setLatLngs`),
 * so routes and markers are not re-rendered per frame.
 */
export function HeatmapLayer({ heatmap, hour, visible }: Props) {
  const map = useMap();
  const layerRef = useRef<HeatLayer | null>(null);
  const hourRef = useRef(hour);

  // Frames are built once per plan; points with negligible intensity are dropped.
  const frames = useMemo<HeatPoint[][]>(
    () =>
      heatmap.intensity.map((row) => {
        const frame: HeatPoint[] = [];
        row.forEach((v, i) => {
          if (v >= 0.05) frame.push([heatmap.points[i][0], heatmap.points[i][1], v]);
        });
        return frame;
      }),
    [heatmap],
  );

  useEffect(() => {
    if (!visible) return;
    // Below the overlay pane (400) so routes and checkpoints stay on top.
    if (!map.getPane(PANE)) {
      const pane = map.createPane(PANE);
      pane.style.zIndex = "350";
      pane.style.pointerEvents = "none";
    }
    const layer = new HeatLayer(frames[Math.min(hourRef.current, frames.length - 1)] ?? [], {
      pane: PANE,
      radius: 28,
      blur: 22,
      max: 1,
      minOpacity: 0.15,
      gradient: GRADIENT,
    });
    // leaflet.heat's typings extend Leaflet 2's generic Layer; at runtime it supports 1.9.
    const asLayer = layer as unknown as Layer;
    asLayer.addTo(map);
    layerRef.current = layer;
    return () => {
      map.removeLayer(asLayer);
      layerRef.current = null;
    };
  }, [map, frames, visible]);

  useEffect(() => {
    hourRef.current = hour;
    layerRef.current?.setLatLngs(frames[Math.min(hour, frames.length - 1)] ?? []);
  }, [frames, hour]);

  return null;
}

"use client";

import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import { useMap } from "react-leaflet";
import type { Heatmap } from "../api/types";
import { heatmapFramePixels } from "../lib/heatmapImage";

const PANE = "weather-heatmap";

interface CanvasOverlayInternals {
  _url: HTMLCanvasElement;
  _image: HTMLCanvasElement;
  _zoomAnimated: boolean;
  options: L.ImageOverlayOptions;
}

/**
 * Leaflet's ImageOverlay positions an element over fixed bounds and zoom-animates it with CSS
 * transforms, so panning and zooming never redraw it. This variant uses a <canvas> holding one
 * pixel per grid cell instead of an <img>: changing the forecast hour is one synchronous
 * `putImageData`, with no image encoding, decoding or flicker. The browser's bilinear scaling
 * turns the coarse grid into a smooth surface.
 */
const CanvasOverlay = L.ImageOverlay.extend({
  _initImage(this: CanvasOverlayInternals) {
    const canvas = this._url;
    this._image = canvas;
    L.DomUtil.addClass(canvas, "leaflet-image-layer");
    if (this._zoomAnimated) L.DomUtil.addClass(canvas, "leaflet-zoom-animated");
    if (this.options.className) L.DomUtil.addClass(canvas, this.options.className);
  },
}) as unknown as new (
  canvas: HTMLCanvasElement,
  bounds: L.LatLngBoundsExpression,
  options?: L.ImageOverlayOptions,
) => L.ImageOverlay;

interface Props {
  heatmap: Heatmap;
  hour: number;
  visible: boolean;
}

export function WeatherHeatmapLayer({ heatmap, hour, visible }: Props) {
  const map = useMap();
  const frames = useMemo(() => heatmapFramePixels(heatmap), [heatmap]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Read when the overlay is (re)created so it starts on the hour currently selected.
  const hourRef = useRef(hour);

  useEffect(() => {
    if (!visible) return;
    if (!map.getPane(PANE)) {
      const pane = map.createPane(PANE);
      pane.style.zIndex = "350"; // below the overlay pane (400) that holds routes and checkpoints
      pane.style.pointerEvents = "none";
    }
    const canvas = document.createElement("canvas");
    canvas.width = heatmap.cols;
    canvas.height = heatmap.rows;
    canvas.setAttribute("aria-hidden", "true");
    drawFrame(canvas, frames, hourRef.current, heatmap);

    const overlay = new CanvasOverlay(canvas, heatmap.bounds, {
      pane: PANE,
      interactive: false,
      className: "weather-heatmap",
    }).addTo(map);
    canvasRef.current = canvas;
    return () => {
      overlay.remove();
      canvasRef.current = null;
    };
  }, [map, heatmap, frames, visible]);

  useEffect(() => {
    hourRef.current = hour;
    if (canvasRef.current) drawFrame(canvasRef.current, frames, hour, heatmap);
  }, [frames, hour, heatmap]);

  return null;
}

function drawFrame(
  canvas: HTMLCanvasElement,
  frames: Uint8ClampedArray<ArrayBuffer>[],
  hour: number,
  heatmap: Heatmap,
) {
  const pixels = frames[Math.max(0, Math.min(hour, frames.length - 1))];
  const ctx = canvas.getContext("2d");
  if (!pixels || !ctx) return;
  ctx.putImageData(new ImageData(pixels, heatmap.cols, heatmap.rows), 0, 0);
}

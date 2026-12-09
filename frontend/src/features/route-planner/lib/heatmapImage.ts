import type { Heatmap, RiskLevelIndex } from "../api/types";
import { RISK_COLOR, RISK_LEVEL_BY_INDEX } from "./risk";

/**
 * Opacity per level: Low stays faint so the corridor is visible without hiding the map;
 * higher levels are stronger. Cells outside the corridor (null) are fully transparent.
 */
const LEVEL_ALPHA: Record<RiskLevelIndex, number> = { 0: 0.14, 1: 0.4, 2: 0.48, 3: 0.56, 4: 0.64 };

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const LEVEL_RGBA: Record<RiskLevelIndex, [number, number, number, number]> = Object.fromEntries(
  ([0, 1, 2, 3, 4] as const).map((i) => [
    i,
    [...hexToRgb(RISK_COLOR[RISK_LEVEL_BY_INDEX[i]]), Math.round(LEVEL_ALPHA[i] * 255)],
  ]),
) as Record<RiskLevelIndex, [number, number, number, number]>;

export function levelToRgba(level: RiskLevelIndex | null): [number, number, number, number] {
  return level === null ? [0, 0, 0, 0] : LEVEL_RGBA[level];
}

/**
 * Pixel data for every hourly frame (one pixel per grid cell, row 0 = north). Built once per
 * plan; changing the forecast hour is then a single `putImageData` on a tiny canvas.
 */
export function heatmapFramePixels(heatmap: Heatmap): Uint8ClampedArray<ArrayBuffer>[] {
  const cells = heatmap.rows * heatmap.cols;
  return heatmap.levels.map((frame) => {
    const pixels = new Uint8ClampedArray(cells * 4);
    for (let i = 0; i < cells; i++) {
      const [r, g, b, a] = levelToRgba(frame[i] ?? null);
      pixels[i * 4] = r;
      pixels[i * 4 + 1] = g;
      pixels[i * 4 + 2] = b;
      pixels[i * 4 + 3] = a;
    }
    return pixels;
  });
}

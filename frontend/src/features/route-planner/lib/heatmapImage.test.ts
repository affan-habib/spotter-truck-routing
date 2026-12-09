import { describe, expect, it } from "vitest";
import type { Heatmap } from "../api/types";
import { heatmapFramePixels, levelToRgba } from "./heatmapImage";

describe("heatmap image", () => {
  it("draws cells outside the corridor fully transparent", () => {
    expect(levelToRgba(null)).toEqual([0, 0, 0, 0]);
  });

  it("makes each higher risk level at least as opaque as the one below", () => {
    const alphas = ([0, 1, 2, 3, 4] as const).map((l) => levelToRgba(l)[3]);
    expect(alphas[0]).toBeGreaterThan(0);
    expect(alphas).toEqual([...alphas].sort((a, b) => a - b));
  });

  it("writes one RGBA pixel per cell in row-major order", () => {
    const heatmap: Heatmap = {
      bounds: [[0, 0], [1, 1]],
      rows: 1,
      cols: 2,
      hours: 2,
      levels: [[null, 4], [0, null]],
    };
    const [first, second] = heatmapFramePixels(heatmap);
    expect(Array.from(first.slice(0, 4))).toEqual([0, 0, 0, 0]);
    expect(Array.from(first.slice(4, 8))).toEqual(levelToRgba(4));
    expect(Array.from(second.slice(0, 4))).toEqual(levelToRgba(0));
  });
});

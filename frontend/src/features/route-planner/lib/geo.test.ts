import { describe, expect, it } from "vitest";
import {
  cumulativeMiles,
  haversineMiles,
  latitudeFromMercatorY,
  mercatorY,
  pointAtMile,
  sampleMiles,
} from "./geo";

describe("geo", () => {
  it("measures Dallas → Houston at roughly 225 straight-line miles", () => {
    const d = haversineMiles([32.7767, -96.797], [29.7604, -95.3698]);
    expect(d).toBeGreaterThan(220);
    expect(d).toBeLessThan(230);
  });

  it("samples every step and always includes the destination", () => {
    expect(sampleMiles(60, 25)).toEqual([0, 25, 50, 60]);
    expect(sampleMiles(50, 25)).toEqual([0, 25, 50]);
  });

  it("interpolates and clamps points along a polyline", () => {
    const line: [number, number][] = [[0, 0], [0, 1], [0, 2]];
    const cum = cumulativeMiles(line);
    const half = cum[2] / 2;
    const [lat, lng] = pointAtMile(line, cum, half);
    expect(lat).toBeCloseTo(0);
    expect(lng).toBeCloseTo(1);
    expect(pointAtMile(line, cum, -5)).toEqual([0, 0]);
    expect(pointAtMile(line, cum, cum[2] + 5)).toEqual([0, 2]);
  });
});

describe("web mercator", () => {
  it("round-trips latitudes", () => {
    for (const lat of [-60, -12.5, 0, 33.3, 47.9, 70]) {
      expect(latitudeFromMercatorY(mercatorY(lat))).toBeCloseTo(lat, 9);
    }
  });

  it("stretches y toward the poles", () => {
    expect(mercatorY(60) - mercatorY(50)).toBeGreaterThan(mercatorY(10) - mercatorY(0));
  });
});

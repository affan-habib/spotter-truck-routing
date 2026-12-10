import { describe, expect, it } from "vitest";
import type { LatLng } from "../api/types";
import { RISK_COLOR } from "./risk";
import { labelPoints, routeColor } from "./routeStyle";
import { testRoute } from "./testPlan";

/** A flat map with 60 pixels to a degree. */
const toPixels = ([lat, lng]: LatLng) => ({ x: lng * 60, y: -lat * 60 });

describe("route style", () => {
  it("gives each route its own colour, and none from the risk ramp", () => {
    const colors = ["a", "b", "c"].map((id) => routeColor(testRoute(id, ["low", "low"])));
    expect(new Set(colors).size).toBe(3);
    for (const color of colors) expect(Object.values(RISK_COLOR)).not.toContain(color);
  });

  it("labels each route where it is farthest from the others", () => {
    const straight = testRoute("a", ["low", "low"]);
    const detour = testRoute("b", ["low", "low"]);
    const [start, end] = straight.geometry as [LatLng, LatLng];
    // The detour shares the first half and then swings north.
    detour.geometry = [start, [40, (start[1] + end[1]) / 2], [40.5, start[1] + (end[1] - start[1]) * 0.8], end];
    const [lat] = labelPoints([straight, detour], "b", toPixels).get("b")!;
    expect(lat).toBeGreaterThan(40.3);
  });

  it("keeps labels from covering each other, also when the selected one is lifted above its line", () => {
    const south = testRoute("a", ["low", "low"]);
    const north = testRoute("b", ["low", "low"]);
    south.geometry = [[40, -105], [40, -95]];
    north.geometry = [[40.5, -105], [40.5, -95]]; // 30 pixels above, where the lifted label is
    const labels = labelPoints([north, south], "a", toPixels);
    const selected = toPixels(labels.get("a")!);
    const other = toPixels(labels.get("b")!);
    expect(Math.abs(selected.x - other.x)).toBeGreaterThanOrEqual(112);
  });
});

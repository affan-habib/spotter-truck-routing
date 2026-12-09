import { describe, expect, it } from "vitest";
import { buildDemoPlan, findDemoCity } from ".";
import { PlanError } from "../errors";
import type { PlanRequest } from "../types";
import { RISK_SCORE } from "../../lib/risk";

const base: PlanRequest = {
  origin: "Denver",
  destination: "Chicago",
  departure_time: "2026-12-10T08:00:00Z",
  load_weight_lb: 35000,
  sample_interval_miles: 25,
};

describe("demo plan", () => {
  it("returns three ranked routes with exactly one recommendation", () => {
    const plan = buildDemoPlan(base);
    expect(plan.routes).toHaveLength(3);
    expect(plan.routes.map((r) => r.rank).sort()).toEqual([1, 2, 3]);
    expect(plan.routes.find((r) => r.rank === 1)?.id).toBe(plan.recommended_route_id);
  });

  it("is deterministic for the same input", () => {
    expect(buildDemoPlan(base)).toEqual(buildDemoPlan(base));
  });

  it("places checkpoints at the requested interval with non-decreasing ETAs", () => {
    for (const interval of [10, 25, 50] as const) {
      const route = buildDemoPlan({ ...base, sample_interval_miles: interval }).routes[0];
      const miles = route.checkpoints.map((c) => c.mile);
      expect(miles[0]).toBe(0);
      expect(miles[1]).toBe(interval);
      expect(miles.at(-1)).toBeCloseTo(route.distance_miles, 0);
      const etas = route.checkpoints.map((c) => Date.parse(c.eta));
      expect(etas).toEqual([...etas].sort((a, b) => a - b));
    }
  });

  it("never rates a heavier load as safer at the same checkpoint", () => {
    const light = buildDemoPlan({ ...base, load_weight_lb: 10000 });
    const heavy = buildDemoPlan({ ...base, load_weight_lb: 45000 });
    light.routes.forEach((route, r) =>
      route.checkpoints.forEach((cp, i) => {
        expect(RISK_SCORE[heavy.routes[r].checkpoints[i].risk_level]).toBeGreaterThanOrEqual(
          RISK_SCORE[cp.risk_level],
        );
      }),
    );
  });

  it("provides 49 hourly heatmap frames over a corridor grid", () => {
    const { heatmap, routes } = buildDemoPlan(base);
    expect(heatmap.hours).toBe(49);
    expect(heatmap.levels).toHaveLength(49);
    for (const frame of heatmap.levels) expect(frame).toHaveLength(heatmap.rows * heatmap.cols);

    const [[south, west], [north, east]] = heatmap.bounds;
    for (const r of routes) {
      for (const [lat, lng] of r.geometry) {
        expect(lat).toBeGreaterThan(south);
        expect(lat).toBeLessThan(north);
        expect(lng).toBeGreaterThan(west);
        expect(lng).toBeLessThan(east);
      }
    }
  });

  it("leaves cells outside the corridor empty and uses only valid levels inside it", () => {
    const { heatmap } = buildDemoPlan(base);
    const frame = heatmap.levels[0];
    const inside = frame.filter((v) => v !== null);
    expect(inside.length).toBeGreaterThan(0);
    expect(inside.length).toBeLessThan(frame.length); // the corners are far from every route
    for (const v of inside) expect([0, 1, 2, 3, 4]).toContain(v);
    // The corridor (which cells are null) is the same in every frame.
    for (const f of heatmap.levels) expect(f.map((v) => v === null)).toEqual(frame.map((v) => v === null));
  });

  it("rejects unknown cities and identical endpoints with a readable error", () => {
    expect(() => findDemoCity("Atlantis")).toThrow(PlanError);
    expect(() => buildDemoPlan({ ...base, destination: "Denver" })).toThrow(/different/);
  });
});

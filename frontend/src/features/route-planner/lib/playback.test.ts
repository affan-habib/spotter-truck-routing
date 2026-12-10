import { describe, expect, it } from "vitest";
import { buildTrack, heatmapFrame, outlookFrom, truckAt } from "./playback";
import { DEPARTURE, testRoute } from "./testPlan";

describe("the truck's position", () => {
  const track = buildTrack(testRoute("a", ["low", "low", "high", "low"]), DEPARTURE);

  it("follows the checkpoints' arrival times", () => {
    expect(track.arrivalHour).toBe(3);
    const truck = truckAt(track, 1.25);
    expect(truck.mile).toBeCloseTo(62.5);
    expect(truck.position[0]).toBeCloseTo(40, 1);
    expect(truck.position[1]).toBeGreaterThan(track.route.checkpoints[1].lng);
    expect(truck.position[1]).toBeLessThan(track.route.checkpoints[2].lng);
    expect(truck.facing).toBe("east");
  });

  it("uses the reading of the checkpoint closest in time", () => {
    expect(truckAt(track, 0).checkpoint.index).toBe(0);
    expect(truckAt(track, 1.4).checkpoint.index).toBe(1);
    expect(truckAt(track, 1.6).checkpoint.index).toBe(2);
  });

  it("moves at each stretch's own speed", () => {
    const route = testRoute("a", ["low", "low", "low"]);
    route.checkpoints[2].eta = new Date(Date.parse(DEPARTURE) + 5 * 3_600_000).toISOString();
    expect(truckAt(buildTrack(route, DEPARTURE), 3).mile).toBeCloseTo(75);
  });

  it("stays at the destination after arriving", () => {
    for (const hour of [3, 30]) {
      const truck = truckAt(track, hour);
      expect(truck).toMatchObject({ arrived: true, mile: 150 });
      expect(truck.checkpoint.index).toBe(3);
    }
    expect(truckAt(track, 2.99).arrived).toBe(false);
  });

  it("faces west on a westbound route", () => {
    const route = testRoute("a", ["low", "low"]);
    route.geometry = route.geometry.map(([lat, lng]) => [lat, -200 - lng]);
    expect(truckAt(buildTrack(route, DEPARTURE), 0.5).facing).toBe("west");
  });

  it("keeps facing the same way where the road turns back for a while", () => {
    const route = testRoute("a", ["low", "low", "low", "low"]);
    const [start, , , end] = route.geometry;
    route.geometry = [start, [40.1, start[1] + 1.5], [40.2, start[1] + 0.8], end];
    const winding = buildTrack(route, DEPARTURE);
    for (let hour = 0; hour <= 3; hour += 0.1) expect(truckAt(winding, hour).facing).toBe("east");
  });
});

describe("stretches", () => {
  it("take the worse level of their two ends, like the route summary", () => {
    const track = buildTrack(testRoute("a", ["low", "high", "low", "low"]), DEPARTURE);
    expect(track.stretches.map((s) => s.level)).toEqual(["high", "high", "low"]);
    expect(track.stretches[1]).toMatchObject({ startMile: 50, endMile: 100, startHour: 1, endHour: 2 });
  });
});

describe("the heatmap frame", () => {
  it("changes on the clock hour, because frame 0 is the departure's clock hour", () => {
    const halfPast = Date.parse(DEPARTURE); // 16:30
    expect(heatmapFrame(halfPast, 0, 49)).toBe(0);
    expect(heatmapFrame(halfPast, 0.49, 49)).toBe(0);
    expect(heatmapFrame(halfPast, 0.5, 49)).toBe(1);
    expect(heatmapFrame(halfPast, 48, 49)).toBe(48);
  });
});

describe("what is ahead", () => {
  const outlook = (levels: Parameters<typeof testRoute>[1], hour: number) => {
    const track = buildTrack(testRoute("a", levels), DEPARTURE);
    return outlookFrom(track, truckAt(track, hour));
  };

  it("warns about High or worse before a nearer Moderate", () => {
    expect(outlook(["low", "moderate", "low", "severe", "low"], 0)).toMatchObject({
      kind: "hazard", level: "severe", miles: 150, minutes: 180,
    });
  });

  it("mentions Moderate when nothing worse is ahead", () => {
    expect(outlook(["low", "low", "moderate", "low"], 0)).toMatchObject({ kind: "hazard", level: "moderate", miles: 100 });
  });

  it("says when the current weather improves, or that it does not", () => {
    expect(outlook(["high", "high", "low"], 0)).toMatchObject({ kind: "easing", from: "high", to: "low", miles: 100 });
    expect(outlook(["high", "high", "high"], 0)).toEqual({ kind: "until-arrival", level: "high" });
  });

  it("says when there is nothing to worry about", () => {
    expect(outlook(["low", "low", "low"], 0)).toEqual({ kind: "clear" });
    expect(outlook(["low", "low", "high"], 2)).toEqual({ kind: "arrived" });
  });
});

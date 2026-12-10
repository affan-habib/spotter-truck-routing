import { describe, expect, it } from "vitest";
import type { Weather } from "../api/types";
import { advance, compassName, isNight, sceneFor } from "./weatherScene";

const calm: Weather = {
  wind_mph: 6, wind_from_degrees: 270, rain_in_hr: 0, snow_in_hr: 0, temperature_f: 40, summary: "Clear",
};

describe("the weather scene", () => {
  it("draws nothing falling on a clear day", () => {
    expect(sceneFor(calm, false)).toMatchObject({ snow: 0, rain: 0, clouds: "none", fog: false });
    expect(sceneFor({ ...calm, summary: "Partly cloudy" }, false).clouds).toBe("some");
    expect(sceneFor({ ...calm, summary: "Freezing fog" }, false)).toMatchObject({ clouds: "full", fog: true });
  });

  it("falls harder in heavier weather, and shows a trace", () => {
    const snow = (inches: number) => sceneFor({ ...calm, summary: "Snow", snow_in_hr: inches }, false).snow;
    expect(snow(0)).toBeGreaterThan(0);
    expect(snow(1.2)).toBeGreaterThan(snow(0.2));
    expect(snow(9)).toBe(1);
  });

  it("draws snow showers as snow and thunderstorms as rain", () => {
    expect(sceneFor({ ...calm, summary: "Snow showers" }, false)).toMatchObject({ rain: 0 });
    expect(sceneFor({ ...calm, summary: "Thunderstorm" }, false)).toMatchObject({ snow: 0, rain: 0.15 });
  });

  it("moves with the wind: from the west to the right, from the east to the left", () => {
    const east = { wind: 0, fall: 0, road: 0 };
    advance(east, sceneFor(calm, false), 1, true);
    const west = { wind: 0, fall: 0, road: 0 };
    advance(west, sceneFor({ ...calm, wind_from_degrees: 90 }, false), 1, false);
    expect(east.wind).toBeGreaterThan(0);
    expect(west.wind).toBe(-east.wind);
    expect(west.road).toBe(0);
  });

  it("names wind directions", () => {
    expect([0, 44, 180, 315, 359].map(compassName)).toEqual(["north", "northeast", "south", "northwest", "north"]);
  });

  it("knows day from night where the truck is", () => {
    const chicago = [41.88, -87.63] as const; // sunrise 7:04 AM and sunset 4:20 PM on December 10
    expect(isNight(Date.parse("2026-12-10T06:45:00-06:00"), ...chicago)).toBe(true);
    expect(isNight(Date.parse("2026-12-10T07:30:00-06:00"), ...chicago)).toBe(false);
    expect(isNight(Date.parse("2026-12-10T16:00:00-06:00"), ...chicago)).toBe(false);
    expect(isNight(Date.parse("2026-12-10T16:45:00-06:00"), ...chicago)).toBe(true);
    expect(isNight(Date.parse("2026-06-21T20:00:00-05:00"), ...chicago)).toBe(false);
  });
});

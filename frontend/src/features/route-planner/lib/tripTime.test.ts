import { describe, expect, it } from "vitest";
import { formatDuration } from "./format";
import { formatTripTime, tripZone, viewerTimeZone } from "./tripTime";

describe("trip time zone", () => {
  it("uses the origin's zone when the API names it", () => {
    expect(tripZone("America/Denver")).toEqual({ id: "America/Denver", label: "Mountain Time", isOrigin: true });
  });

  it("falls back to the viewer's zone, and says so, when it is missing or unknown", () => {
    for (const zone of [undefined, null, "", "Mars/Olympus"]) {
      expect(tripZone(zone)).toMatchObject({ id: viewerTimeZone(), isOrigin: false });
    }
  });

  it("formats the same moment differently per zone", () => {
    expect(formatTripTime("2026-12-10T16:30:00Z", "America/Denver")).toBe("Thu 9:30 AM");
    expect(formatTripTime("2026-12-10T16:30:00Z", "America/New_York")).toBe("Thu 11:30 AM");
  });
});

describe("durations", () => {
  it("never shows 60 minutes", () => {
    expect(formatDuration(119.7)).toBe("2 h 00 m");
    expect(formatDuration(59.6)).toBe("1 h 00 m");
    expect(formatDuration(54)).toBe("54 min");
  });
});

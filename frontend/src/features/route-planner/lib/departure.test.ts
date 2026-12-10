import { describe, expect, it } from "vitest";
import { dayOptions, formatDeparture, initialDeparture, nextHour, startOfDay, withClock } from "./departure";

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const now = at(10, 12, 20);

describe("scheduled departures", () => {
  it("offers the next whole hour first, also across midnight", () => {
    expect(nextHour(now)).toBe(at(10, 13));
    expect(nextHour(at(10, 23, 50))).toBe(at(11, 0));
  });

  it("starts at the time set before, also within the current hour, until it has passed", () => {
    expect(initialDeparture(at(10, 12, 30), now)).toBe(at(10, 12, 30));
    expect(initialDeparture(at(12, 6), now)).toBe(at(12, 6));
    expect(initialDeparture(at(10, 12, 15), now)).toBe(at(10, 13));
    expect(initialDeparture(null, now)).toBe(at(10, 13));
  });

  it("offers today and the next six days", () => {
    const labels = dayOptions(now).map((day) => day.label);
    expect(labels).toEqual(["Today", "Tomorrow", "Sat, Dec 12", "Sun, Dec 13", "Mon, Dec 14", "Tue, Dec 15", "Wed, Dec 16"]);
  });

  it("leaves out today when no quarter hour is left", () => {
    expect(dayOptions(at(10, 23, 50))[0].label).toBe("Tomorrow");
  });

  it("moves a time that has passed to the next quarter hour", () => {
    expect(withClock(startOfDay(now), 15, 45, now)).toBe(at(10, 15, 45));
    expect(withClock(startOfDay(now), 9, 0, now)).toBe(at(10, 12, 30));
    expect(withClock(at(11, 0), 9, 0, now)).toBe(at(11, 9));
  });

  it("writes a departure with its day", () => {
    expect(formatDeparture(at(10, 16, 6), now)).toBe("Today, 4:06 PM");
    expect(formatDeparture(at(11, 6), now)).toBe("Tomorrow, 6:00 AM");
    expect(formatDeparture(at(12, 6, 15), now)).toBe("Sat, Dec 12, 6:15 AM");
  });
});

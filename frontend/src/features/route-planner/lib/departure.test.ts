import { describe, expect, it } from "vitest";
import { dayOptions, moveToDay, nextHour, startOfDay, timeOptions } from "./departure";

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const now = at(10, 12, 20);

describe("scheduled departures", () => {
  it("offers the next whole hour first, also across midnight", () => {
    expect(nextHour(now)).toBe(at(10, 13));
    expect(nextHour(at(10, 23, 50))).toBe(at(11, 0));
  });

  it("offers today and the next six days", () => {
    const labels = dayOptions(now, at(10, 13)).map((day) => day.label);
    expect(labels).toEqual(["Today", "Tomorrow", "Sat, Dec 12", "Sun, Dec 13", "Mon, Dec 14", "Tue, Dec 15", "Wed, Dec 16"]);
  });

  it("leaves out today when no quarter hour is left", () => {
    expect(dayOptions(at(10, 23, 50), at(11, 0))[0].label).toBe("Tomorrow");
  });

  it("offers quarter hours that are still to come", () => {
    const today = timeOptions(now, at(10, 13));
    expect(today[0]).toEqual({ ms: at(10, 12, 30), label: "12:30 PM" });
    expect(today.at(-1)?.ms).toBe(at(10, 23, 45));
    expect(timeOptions(now, at(11, 13))).toHaveLength(96);
  });

  it("keeps showing a chosen time that has passed", () => {
    expect(timeOptions(at(10, 15), at(10, 13))[0].ms).toBe(at(10, 13));
    expect(dayOptions(at(11, 9), at(10, 13))[0]).toEqual({ ms: startOfDay(at(10, 13)), label: "Thu, Dec 10" });
  });

  it("keeps the clock time on another day, unless it has passed", () => {
    expect(moveToDay(at(10, 13), at(12, 0), now)).toBe(at(12, 13));
    expect(moveToDay(at(12, 6), at(10, 0), now)).toBe(at(10, 12, 30));
  });
});

import { describe, expect, it } from "vitest";
import { validateTrip, type TripFields } from "./tripForm";

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const now = at(10, 12);
const trip: TripFields = {
  origin: "Denver, CO",
  destination: "Chicago, IL",
  departure: at(10, 13),
  load: "36000",
};

describe("validateTrip", () => {
  it("accepts a complete trip", () => {
    expect(validateTrip(trip, now)).toEqual({});
  });

  it("asks for both places, and for two different ones", () => {
    expect(validateTrip({ ...trip, origin: " ", destination: "" }, now)).toEqual({
      origin: "Enter where the trip starts.",
      destination: "Enter where the trip ends.",
    });
    expect(validateTrip({ ...trip, destination: " denver, co " }, now).destination).toBe(
      "Choose a destination different from the origin.",
    );
  });

  it("accepts departures from an hour ago up to seven days ahead, like the API", () => {
    expect(validateTrip({ ...trip, departure: at(10, 11) }, now)).toEqual({});
    expect(validateTrip({ ...trip, departure: at(17, 12) }, now)).toEqual({});
    expect(validateTrip({ ...trip, departure: at(10, 10, 59) }, now).departure).toBe(
      "Choose a departure time no more than an hour in the past.",
    );
    expect(validateTrip({ ...trip, departure: at(17, 12, 1) }, now).departure).toBe(
      "Choose a departure time within the next 7 days.",
    );
    expect(validateTrip({ ...trip, departure: null }, now)).toEqual({});
  });

  it("checks the load as it will be sent, in whole pounds", () => {
    expect(validateTrip({ ...trip, load: "80000.4" }, now)).toEqual({});
    for (const load of ["", "0", "0.4", "-5", "80001", "heavy"]) {
      expect(validateTrip({ ...trip, load }, now).load).toBe("Enter a load between 1 and 80,000 lb.");
    }
  });
});

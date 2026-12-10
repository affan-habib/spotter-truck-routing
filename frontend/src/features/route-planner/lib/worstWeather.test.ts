import { describe, expect, it } from "vitest";
import { buildTrack } from "./playback";
import { DEPARTURE, testRoute } from "./testPlan";
import { describeWorst } from "./worstWeather";

describe("a route's worst weather", () => {
  const describeRoute = (route: ReturnType<typeof testRoute>) =>
    describeWorst(route, buildTrack(route, DEPARTURE).stretches);

  it("says how much there is and where it starts", () => {
    expect(describeRoute(testRoute("a", ["low", "low", "high", "low"]))).toBe("100 mi of High risk from mile 50");
    expect(describeRoute(testRoute("a", ["severe", "low", "low"]))).toBe("50 mi of Severe risk from the start");
    expect(describeRoute(testRoute("a", ["low", "low"]))).toBe("Low risk the whole way");
  });
});

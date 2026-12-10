import { describe, expect, it } from "vitest";
import { buildTrack } from "./playback";
import { describeWorst, explainRecommendation } from "./recommendation";
import { DEPARTURE, testRoute } from "./testPlan";

describe("the recommendation", () => {
  it("compares the recommended route with the fastest one", () => {
    const fastest = testRoute("a", ["low", "high", "low", "low"], { minutes: 180 });
    const safest = testRoute("b", ["low", "low", "low", "low", "low"], { minutes: 234 });
    const slowest = testRoute("c", ["low", "low", "low", "low", "low"], { minutes: 300 });
    expect(explainRecommendation([fastest, safest, slowest], "b")).toBe(
      "Route B avoids 100 mi of High risk on Route A. It takes 54 min longer.",
    );
  });

  it("names both amounts when the recommended route has some of the same risk", () => {
    const fastest = testRoute("a", ["no_travel", "no_travel", "no_travel"], { minutes: 100 });
    const safest = testRoute("b", ["no_travel", "low", "low"], { minutes: 190 });
    expect(explainRecommendation([fastest, safest], "b")).toBe(
      "Route B has 50 mi of No Travel conditions, compared with 100 mi on Route A. It takes 1 h 30 m longer.",
    );
  });

  it("keeps a decimal when whole miles would look equal", () => {
    const fastest = testRoute("a", ["low", "low"], { minutes: 60 });
    const safest = testRoute("b", ["low", "low"], { minutes: 70 });
    fastest.summary.miles_by_level.high = 12.4;
    safest.summary.miles_by_level.high = 12.1;
    expect(explainRecommendation([fastest, safest], "b")).toContain("has 12.1 mi of High risk, compared with 12.4 mi");
  });

  it("falls back to the average risk", () => {
    const fastest = testRoute("a", ["moderate", "moderate"], { minutes: 60 });
    const safest = testRoute("b", ["low", "low"], { minutes: 70 });
    expect(explainRecommendation([fastest, safest], "b")).toBe(
      "Route B has the lower average risk: 0.00, compared with 1.00 on Route A (0 is Low, 4 is No Travel). It takes 10 min longer.",
    );
  });

  it("explains a recommended route that is also the fastest, and a single route", () => {
    const a = testRoute("a", ["low", "low"], { minutes: 60 });
    const b = testRoute("b", ["low", "low"], { minutes: 70 });
    expect(explainRecommendation([a, b], "a")).toBe("Route A is the fastest route, and no other route has less weather risk.");
    expect(explainRecommendation([a], "a")).toBe("Route A is the only route found.");
  });
});

describe("a route's worst weather", () => {
  const describeRoute = (route: ReturnType<typeof testRoute>) =>
    describeWorst(route, buildTrack(route, DEPARTURE).stretches);

  it("says how much there is and where it starts", () => {
    expect(describeRoute(testRoute("a", ["low", "low", "high", "low"]))).toBe("100 mi of High risk from mile 50");
    expect(describeRoute(testRoute("a", ["severe", "low", "low"]))).toBe("50 mi of Severe risk from the start");
    expect(describeRoute(testRoute("a", ["low", "low"]))).toBe("Low risk the whole way");
  });
});

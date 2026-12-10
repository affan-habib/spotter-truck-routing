import type { Checkpoint, RiskLevel, RouteOption } from "../api/types";

export const DEPARTURE = "2026-12-10T16:30:00Z";

/**
 * A route due east from (40, -100) for unit tests, at 50 mph with a checkpoint every 50 miles.
 * `levels` gives the risk at each checkpoint.
 */
export function testRoute(id: string, levels: RiskLevel[], { minutes }: { minutes?: number } = {}): RouteOption {
  const milesPerDegree = 69.0934 * Math.cos((40 * Math.PI) / 180);
  const miles = (levels.length - 1) * 50;
  const checkpoints: Checkpoint[] = levels.map((risk_level, index) => ({
    index,
    lat: 40,
    lng: -100 + (index * 50) / milesPerDegree,
    mile: index * 50,
    eta: new Date(Date.parse(DEPARTURE) + index * 3_600_000).toISOString(),
    weather: { wind_mph: 10, wind_from_degrees: 270, rain_in_hr: 0, snow_in_hr: 0, temperature_f: 40, summary: "Clear" },
    risk_level,
    risk_reasons: [],
  }));
  const miles_by_level = { low: 0, moderate: 0, high: 0, severe: 0, no_travel: 0 };
  const order: RiskLevel[] = ["low", "moderate", "high", "severe", "no_travel"];
  for (let i = 1; i < levels.length; i++) {
    const worse = order[Math.max(order.indexOf(levels[i - 1]), order.indexOf(levels[i]))];
    miles_by_level[worse] += 50;
  }
  const average_risk = order.reduce((sum, level, score) => sum + score * miles_by_level[level], 0) / miles;
  return {
    id,
    name: `Route ${id.toUpperCase()}`,
    distance_miles: miles,
    duration_minutes: minutes ?? (levels.length - 1) * 60,
    geometry: checkpoints.map((cp) => [cp.lat, cp.lng]),
    checkpoints,
    summary: { miles_by_level, average_risk, worst_level: order[Math.max(...levels.map((l) => order.indexOf(l)))] },
    rank: 1,
  };
}

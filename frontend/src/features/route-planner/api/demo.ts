/**
 * DEMO DATA ONLY: used when NEXT_PUBLIC_API_URL is not set, so the UI can be built
 * and reviewed before the Django backend exists. Routes are synthetic curves between
 * known cities and weather comes from a seeded storm model, not a forecast.
 *
 * The risk classification below mirrors the assessment's rules so demo output is
 * plausible; the backend is the source of truth for real plans.
 */
import { PlanError } from "./errors";
import type {
  Checkpoint,
  Heatmap,
  LatLng,
  Place,
  PlanRequest,
  PlanResponse,
  RiskLevel,
  RouteOption,
  Weather,
} from "./types";
import { RISK_LEVELS } from "./types";
import { cumulativeMiles, haversineMiles, pointAtMile, sampleMiles } from "../lib/geo";
import { RISK_LABEL, RISK_SCORE, worseOf } from "../lib/risk";

export const DEMO_CITIES: Place[] = [
  { name: "Albuquerque, NM", lat: 35.0844, lng: -106.6504 },
  { name: "Atlanta, GA", lat: 33.749, lng: -84.388 },
  { name: "Austin, TX", lat: 30.2672, lng: -97.7431 },
  { name: "Chicago, IL", lat: 41.8781, lng: -87.6298 },
  { name: "Dallas, TX", lat: 32.7767, lng: -96.797 },
  { name: "Denver, CO", lat: 39.7392, lng: -104.9903 },
  { name: "Houston, TX", lat: 29.7604, lng: -95.3698 },
  { name: "Kansas City, MO", lat: 39.0997, lng: -94.5786 },
  { name: "Las Vegas, NV", lat: 36.1699, lng: -115.1398 },
  { name: "Los Angeles, CA", lat: 34.0522, lng: -118.2437 },
  { name: "Memphis, TN", lat: 35.1495, lng: -90.049 },
  { name: "Minneapolis, MN", lat: 44.9778, lng: -93.265 },
  { name: "Nashville, TN", lat: 36.1627, lng: -86.7816 },
  { name: "Oklahoma City, OK", lat: 35.4676, lng: -97.5164 },
  { name: "Omaha, NE", lat: 41.2565, lng: -95.9345 },
  { name: "Phoenix, AZ", lat: 33.4484, lng: -112.074 },
  { name: "Salt Lake City, UT", lat: 40.7608, lng: -111.891 },
  { name: "St. Louis, MO", lat: 38.627, lng: -90.1994 },
];

const HEATMAP_HOURS = 49; // 0..48 inclusive
const HEATMAP_GRID = 28;
const SIMULATED_LATENCY_MS = 500;

const VARIANTS = [
  { id: "a", name: "Route A", bulge: 0, speedMph: 58 },
  { id: "b", name: "Route B", bulge: 0.16, speedMph: 55 },
  { id: "c", name: "Route C", bulge: -0.13, speedMph: 53 },
];

// ---------- seeded randomness ----------

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- geocoding ----------

export function findDemoCity(query: string): Place {
  const q = query.trim().toLowerCase();
  const match = DEMO_CITIES.find(
    (c) => c.name.toLowerCase() === q || c.name.toLowerCase().startsWith(q),
  );
  if (!q || !match) {
    throw new PlanError(
      `Demo mode only knows these cities: ${DEMO_CITIES.map((c) => c.name).join("; ")}.`,
    );
  }
  return match;
}

// ---------- synthetic weather ----------

interface Storm {
  lat: number;
  lng: number;
  dLatPerHour: number;
  dLngPerHour: number;
  radiusDeg: number;
  peakWindMph: number;
  peakPrecipInHr: number;
  kind: "rain" | "snow";
}

function makeStorms(rand: () => number, origin: Place, destination: Place): Storm[] {
  return [0.3, 0.55, 0.8].map((t) => {
    const lat = origin.lat + (destination.lat - origin.lat) * t + (rand() - 0.5) * 3;
    return {
      lat,
      lng: origin.lng + (destination.lng - origin.lng) * t + (rand() - 0.5) * 3 - 4,
      dLatPerHour: (rand() - 0.5) * 0.15,
      dLngPerHour: 0.12 + rand() * 0.2,
      radiusDeg: 0.8 + rand() * 1.2,
      peakWindMph: 25 + rand() * 40,
      peakPrecipInHr: 0.2 + rand() * 1.1,
      kind: lat > 38.5 && rand() > 0.4 ? "snow" : "rain",
    };
  });
}

function weatherAt(storms: Storm[], lat: number, lng: number, hours: number): Weather {
  let wind = 8;
  let rain = 0;
  let snow = 0;
  for (const s of storms) {
    const cLat = s.lat + s.dLatPerHour * hours;
    const cLng = s.lng + s.dLngPerHour * hours;
    const d2 = (lat - cLat) ** 2 + (lng - cLng) ** 2;
    const g = Math.exp(-d2 / (2 * s.radiusDeg ** 2));
    wind += s.peakWindMph * g;
    if (s.kind === "rain") rain += s.peakPrecipInHr * g;
    else snow += s.peakPrecipInHr * 3 * g;
  }
  const round = (n: number, p: number) => Math.round(n * 10 ** p) / 10 ** p;
  const summary =
    snow >= 0.5 ? "Snow" : rain >= 0.1 ? "Rain" : wind >= 25 ? "Windy" : "Fair";
  return {
    wind_mph: round(wind, 0),
    rain_in_hr: round(rain, 2),
    snow_in_hr: round(snow, 2),
    temperature_f: round(snow > 0.1 ? 28 : 55 - (lat - 30), 0),
    summary,
  };
}

// ---------- risk rules (mirror of the assessment brief) ----------

function classify(w: Weather, loadLb: number): { level: RiskLevel; reasons: string[] } {
  const reasons: string[] = [];
  let level: RiskLevel = "low";
  const raise = (l: RiskLevel, reason: string) => {
    if (l !== "low") reasons.push(`${RISK_LABEL[l]}: ${reason}`);
    level = worseOf(level, l);
  };

  const wind = w.wind_mph;
  raise(
    wind >= 55 ? "no_travel" : wind >= 45 ? "severe" : wind >= 35 ? "high" : wind >= 25 ? "moderate" : "low",
    `wind ${wind} mph`,
  );
  const rain = w.rain_in_hr;
  raise(
    rain > 1 ? "no_travel" : rain >= 0.5 ? "severe" : rain >= 0.25 ? "high" : rain >= 0.1 ? "moderate" : "low",
    `rain ${rain} in/hr`,
  );
  const snow = w.snow_in_hr;
  raise(
    snow > 3 ? "no_travel" : snow >= 2 ? "severe" : snow >= 1 ? "high" : snow >= 0.5 ? "moderate" : "low",
    `snow ${snow} in/hr`,
  );
  const load = `${loadLb.toLocaleString("en-US")} lb load`;
  if (wind >= 45 && wind < 55 && loadLb > 30000) raise("no_travel", `wind ${wind} mph with ${load}`);
  if (wind >= 35 && wind < 45 && loadLb > 40000) raise("severe", `wind ${wind} mph with ${load}`);
  return { level, reasons };
}

// ---------- routes ----------

function routeGeometry(o: Place, d: Place, bulge: number): LatLng[] {
  const dLat = d.lat - o.lat;
  const dLng = d.lng - o.lng;
  const steps = Math.max(20, Math.ceil(haversineMiles([o.lat, o.lng], [d.lat, d.lng]) / 3));
  const out: LatLng[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const arc = Math.sin(Math.PI * t) * bulge + Math.sin(3 * Math.PI * t) * bulge * 0.15;
    // perpendicular to the straight line, scaled by its length
    out.push([o.lat + dLat * t + -dLng * arc, o.lng + dLng * t + dLat * arc]);
  }
  return out;
}

function buildRoute(
  variant: (typeof VARIANTS)[number],
  req: PlanRequest,
  origin: Place,
  destination: Place,
  storms: Storm[],
): RouteOption {
  const geometry = routeGeometry(origin, destination, variant.bulge);
  const cumulative = cumulativeMiles(geometry);
  const distance = cumulative[cumulative.length - 1];
  const departMs = new Date(req.departure_time).getTime();

  const checkpoints: Checkpoint[] = sampleMiles(distance, req.sample_interval_miles).map(
    (mile, index) => {
      const [lat, lng] = pointAtMile(geometry, cumulative, mile);
      const hours = mile / variant.speedMph;
      const weather = weatherAt(storms, lat, lng, hours);
      const { level, reasons } = classify(weather, req.load_weight_lb);
      return {
        index,
        lat,
        lng,
        mile: Math.round(mile * 10) / 10,
        eta: new Date(departMs + hours * 3_600_000).toISOString(),
        weather,
        risk_level: level,
        risk_reasons: reasons,
      };
    },
  );

  // Each segment between consecutive checkpoints takes the worse of its two ends.
  const milesByLevel = Object.fromEntries(RISK_LEVELS.map((l) => [l, 0])) as Record<RiskLevel, number>;
  let weighted = 0;
  let worst: RiskLevel = "low";
  for (let i = 1; i < checkpoints.length; i++) {
    const seg = checkpoints[i].mile - checkpoints[i - 1].mile;
    const lvl = worseOf(checkpoints[i].risk_level, checkpoints[i - 1].risk_level);
    milesByLevel[lvl] += seg;
    weighted += RISK_SCORE[lvl] * seg;
    worst = worseOf(worst, lvl);
  }
  for (const l of RISK_LEVELS) milesByLevel[l] = Math.round(milesByLevel[l] * 10) / 10;

  return {
    id: variant.id,
    name: variant.name,
    distance_miles: Math.round(distance * 10) / 10,
    duration_minutes: Math.round((distance / variant.speedMph) * 60),
    geometry,
    checkpoints,
    summary: {
      miles_by_level: milesByLevel,
      average_risk: distance > 0 ? Math.round((weighted / distance) * 100) / 100 : 0,
      worst_level: worst,
    },
    rank: 0,
  };
}

/** No Travel miles first (stricter than Severe), then the brief's order. */
const COMPARE_KEYS: { key: (r: RouteOption) => number; reason: string }[] = [
  { key: (r) => r.summary.miles_by_level.no_travel, reason: "fewest No Travel miles" },
  { key: (r) => r.summary.miles_by_level.severe, reason: "fewest Severe miles" },
  { key: (r) => r.summary.miles_by_level.high, reason: "fewest High miles" },
  { key: (r) => r.summary.average_risk, reason: "lowest average risk" },
  { key: (r) => r.duration_minutes, reason: "shortest travel time" },
];

function compareRoutes(a: RouteOption, b: RouteOption): number {
  for (const { key } of COMPARE_KEYS) {
    const diff = key(a) - key(b);
    if (diff !== 0) return diff;
  }
  return 0;
}

function recommendationReason(best: RouteOption, runnerUp: RouteOption | undefined): string {
  if (!runnerUp) return `${best.name} is the only route.`;
  const decisive = COMPARE_KEYS.find(({ key }) => key(best) !== key(runnerUp));
  return decisive
    ? `${best.name} is recommended: ${decisive.reason} (compared with ${runnerUp.name}).`
    : `${best.name} is recommended; it ties with ${runnerUp.name} on every criterion.`;
}

// ---------- heatmap ----------

function buildHeatmap(routes: RouteOption[], storms: Storm[]): Heatmap {
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const r of routes) {
    for (const [lat, lng] of r.geometry) {
      minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
      minLng = Math.min(minLng, lng); maxLng = Math.max(maxLng, lng);
    }
  }
  const pad = 1;
  minLat -= pad; maxLat += pad; minLng -= pad; maxLng += pad;

  const points: LatLng[] = [];
  for (let i = 0; i < HEATMAP_GRID; i++) {
    for (let j = 0; j < HEATMAP_GRID; j++) {
      points.push([
        minLat + ((maxLat - minLat) * i) / (HEATMAP_GRID - 1),
        minLng + ((maxLng - minLng) * j) / (HEATMAP_GRID - 1),
      ]);
    }
  }
  const intensity = Array.from({ length: HEATMAP_HOURS }, (_, h) =>
    points.map(([lat, lng]) => {
      const w = weatherAt(storms, lat, lng, h);
      const v = Math.max((w.wind_mph - 15) / 40, w.rain_in_hr / 1, w.snow_in_hr / 3);
      return Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
    }),
  );
  return { hours: HEATMAP_HOURS, points, intensity };
}

// ---------- entry point ----------

export function buildDemoPlan(req: PlanRequest): PlanResponse {
  const origin = findDemoCity(req.origin);
  const destination = findDemoCity(req.destination);
  if (origin.name === destination.name) {
    throw new PlanError("Origin and destination must be different cities.");
  }
  const rand = mulberry32(hashString(`${origin.name}|${destination.name}`));
  const storms = makeStorms(rand, origin, destination);

  const routes = VARIANTS.map((v) => buildRoute(v, req, origin, destination, storms));
  const ranked = [...routes].sort(compareRoutes);
  ranked.forEach((r, i) => (r.rank = i + 1));

  return {
    origin,
    destination,
    departure_time: req.departure_time,
    load_weight_lb: req.load_weight_lb,
    sample_interval_miles: req.sample_interval_miles,
    routes,
    recommended_route_id: ranked[0].id,
    recommendation_reason: recommendationReason(ranked[0], ranked[1]),
    heatmap: buildHeatmap(routes, storms),
  };
}

export function demoPlan(req: PlanRequest, signal?: AbortSignal): Promise<PlanResponse> {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      try {
        resolve(buildDemoPlan(req));
      } catch (e) {
        reject(e);
      }
    }, SIMULATED_LATENCY_MS);
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
  });
}

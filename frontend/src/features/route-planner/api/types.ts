/**
 * Wire contract between the frontend and the Django API (`POST /api/routes/plan/`).
 * Field names are snake_case to match the JSON the backend returns; see
 * docs/design/low-level-design.md for the authoritative description.
 */

export const RISK_LEVELS = ["low", "moderate", "high", "severe", "no_travel"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const SAMPLE_INTERVALS = [10, 25, 50] as const;
export type SampleInterval = (typeof SAMPLE_INTERVALS)[number];

/** [latitude, longitude] */
export type LatLng = [number, number];

export interface PlanRequest {
  origin: string;
  destination: string;
  /** ISO-8601 with timezone offset. */
  departure_time: string;
  load_weight_lb: number;
  sample_interval_miles: SampleInterval;
}

export interface Place {
  name: string;
  lat: number;
  lng: number;
}

export interface Weather {
  wind_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
  temperature_f: number | null;
  summary: string;
}

export interface Checkpoint {
  index: number;
  lat: number;
  lng: number;
  /** Miles from the origin along this route. */
  mile: number;
  /** Estimated arrival at this checkpoint, ISO-8601. */
  eta: string;
  weather: Weather;
  risk_level: RiskLevel;
  /** Human-readable rules that produced `risk_level`, e.g. "Wind 47 mph with 36,000 lb load". */
  risk_reasons: string[];
}

export interface RouteSummary {
  miles_by_level: Record<RiskLevel, number>;
  /** Mile-weighted mean of risk scores (low=0 … no_travel=4). */
  average_risk: number;
  worst_level: RiskLevel;
}

export interface RouteOption {
  id: string;
  name: string;
  distance_miles: number;
  duration_minutes: number;
  geometry: LatLng[];
  checkpoints: Checkpoint[];
  summary: RouteSummary;
  /** 1 = recommended. */
  rank: number;
}

export interface Heatmap {
  /** Number of hourly frames; frame 0 is the departure hour. */
  hours: number;
  points: LatLng[];
  /** intensity[hour][pointIndex], normalized to 0..1. */
  intensity: number[][];
}

export interface PlanResponse {
  origin: Place;
  destination: Place;
  departure_time: string;
  load_weight_lb: number;
  sample_interval_miles: SampleInterval;
  routes: RouteOption[];
  recommended_route_id: string;
  recommendation_reason: string;
  heatmap: Heatmap;
}

export type PlanSource = "api" | "demo";

export interface PlanResult {
  plan: PlanResponse;
  source: PlanSource;
}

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
  /** Compass direction the wind comes from, 0 to 360 (270 is west); null when not known. */
  wind_from_degrees: number | null;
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

/** Risk level as a number: 0 Low, 1 Moderate, 2 High, 3 Severe, 4 No Travel. */
export type RiskLevelIndex = 0 | 1 | 2 | 3 | 4;

/**
 * Hourly risk grid covering the trip corridor. Each cell is classified with the same rules
 * as a checkpoint (including the load rules), so heatmap colours match checkpoint levels.
 */
export interface Heatmap {
  /** Outer edges of the grid: [[south, west], [north, east]]. */
  bounds: [LatLng, LatLng];
  rows: number;
  cols: number;
  /** Number of hourly frames. Frame 0 is the departure hour; frame 48 is 48 hours later. */
  hours: number;
  /**
   * levels[hour][row * cols + col], or null for cells outside the corridor.
   * Row 0 is the northern edge. Rows are evenly spaced in Web Mercator y, so the grid can be
   * drawn as one image stretched over `bounds` without distortion.
   */
  levels: (RiskLevelIndex | null)[][];
}

/** A service whose data appears in the plan, listed for attribution. */
export interface DataSource {
  role: "routing" | "geocoding" | "weather";
  name: string;
  url: string;
}

export interface PlanResponse {
  origin: Place;
  destination: Place;
  departure_time: string;
  /** IANA zone of the origin, such as "America/Denver"; null or missing when it is not known. */
  time_zone?: string | null;
  load_weight_lb: number;
  sample_interval_miles: SampleInterval;
  routes: RouteOption[];
  recommended_route_id: string;
  recommendation_reason: string;
  heatmap: Heatmap;
  data_sources: DataSource[];
  /** Plain-language notes to show with the results, e.g. that fewer than three routes exist. */
  notices: string[];
}

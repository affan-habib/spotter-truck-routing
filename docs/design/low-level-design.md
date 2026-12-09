# Low-Level Design: Weather-Aware Truck Routing

Companion to the [high-level design](high-level-design.md). Sections marked **(implemented)**
describe code in this repository. Sections marked **(proposed)** describe the backend still to
be built, pending review of the [ADRs](../adr/README.md).

---

## 1. API contract (implemented on the frontend, proposed on the backend)

The frontend types live in `frontend/src/features/route-planner/api/types.ts`; this section is
their reference.

### `POST /api/routes/plan/`

Request:

```json
{
  "origin": "Denver, CO",
  "destination": "Chicago, IL",
  "departure_time": "2026-12-10T14:00:00.000Z",
  "load_weight_lb": 36000,
  "sample_interval_miles": 25
}
```

| Field | Validation |
|-------|------------|
| `origin`, `destination` | non-empty, ≤ 200 chars, must geocode, must differ |
| `departure_time` | ISO-8601 with offset; not more than 1 h in the past; ETA of the last checkpoint must be inside the forecast horizon (16 days) |
| `load_weight_lb` | integer 1–80,000 |
| `sample_interval_miles` | one of `10`, `25`, `50` |

Response `200`:

```jsonc
{
  "origin":      { "name": "Denver, CO, USA", "lat": 39.74, "lng": -104.99 },
  "destination": { "name": "Chicago, IL, USA", "lat": 41.88, "lng": -87.63 },
  "departure_time": "2026-12-10T14:00:00Z",
  "load_weight_lb": 36000,
  "sample_interval_miles": 25,
  "recommended_route_id": "b",
  "recommendation_reason": "Route B is recommended: fewest Severe miles (compared with Route A).",
  "routes": [{
    "id": "a", "name": "Route A", "rank": 2,
    "distance_miles": 1003.4, "duration_minutes": 905,
    "geometry": [[39.74, -104.99], "..."],          // [lat, lng], simplified
    "summary": {
      "miles_by_level": { "low": 600, "moderate": 200, "high": 100, "severe": 103.4, "no_travel": 0 },
      "average_risk": 0.71,                         // mile-weighted, low=0 … no_travel=4
      "worst_level": "severe"
    },
    "checkpoints": [{
      "index": 0, "lat": 39.74, "lng": -104.99, "mile": 0,
      "eta": "2026-12-10T14:00:00Z",
      "weather": { "wind_mph": 12, "rain_in_hr": 0, "snow_in_hr": 0, "temperature_f": 34, "summary": "Fair" },
      "risk_level": "low",
      "risk_reasons": []
    }]
  }],
  "heatmap": {
    "hours": 49,                       // frames 0..48 from the departure hour
    "points": [[40.1, -103.2], "..."],  // corridor grid
    "intensity": [[0.0, 0.31, "..."]]   // intensity[hour][point], 0..1
  }
}
```

Errors are `{"detail": "<message the driver can read>"}` (plus `errors` per field for 400):

| Status | When |
|--------|------|
| 400 | Validation failure |
| 422 | A place could not be geocoded, or no drivable route exists |
| 429 | Per-IP throttle exceeded |
| 502 | Routing or weather provider failed or timed out after a retry |

---

## 2. Frontend (implemented)

```
frontend/src/
  app/page.tsx                      → renders <RoutePlanner/>
  features/route-planner/
    api/types.ts                    wire contract (above)
    api/client.ts                   planRoutes(): fetch or demo; readable PlanError messages
    api/errors.ts                   PlanError
    api/demo.ts, demoCities.ts      seeded demo generator (ADR-0007), loaded on demand
    hooks/usePlanRoutes.ts          owns the in-flight request (abort + late-response guard)
    components/
      RoutePlanner.tsx              page state: selected route, forecast hour, heatmap toggle
      PlannerForm.tsx               inputs + validation; browser-only (use(browser()))
      RouteList.tsx                 ranked cards, miles-by-risk bar, checkpoint table
      RouteMap.tsx                  Leaflet map (next/dynamic, ssr:false)
      HeatmapLayer.tsx              imperative leaflet.heat layer; frame swap on slider
      ForecastSlider.tsx            0–48 h range, play/pause timer
      RiskLegend.tsx
    lib/geo.ts                      haversine, cumulative miles, point at mile, sample miles
    lib/risk.ts                     level scores, labels, colours
    lib/segments.ts                 split a route into risk-coloured pieces
    lib/format.ts                   durations, miles, local-time ETAs
```

**State ownership**

| State | Owner | Notes |
|-------|-------|-------|
| Request lifecycle (`result`, `pending`, `error`) | `usePlanRoutes` | A new submit aborts the previous one. Responses for aborted requests are dropped. The last good plan stays on screen while a new one loads or fails. The request is aborted on unmount. |
| Selected route | `RoutePlanner` | Keyed to the plan object, so a new plan selects its recommended route without an effect. |
| Forecast hour, heatmap visibility | `RoutePlanner` | Reset to hour 0 on each submit. |
| Leaflet heat layer | `HeatmapLayer` | Created when the plan or visibility changes and removed in effect cleanup. Slider ticks call only `setLatLngs`. |
| Play timer | `ForecastSlider` | `setInterval` with cleanup. Moving the slider by hand stops playback. |

**Rendering performance**
- `MapContainer preferCanvas`: all polylines and circle markers share one canvas.
- `RouteLayers` is `memo`ised. A slider change re-renders `RouteMap`, but the route subtree is skipped.
- Heat frames (`[lat, lng, intensity][]`) are built once per plan with `useMemo`. Points under 0.05 intensity are dropped.
- The demo generator and Leaflet are code-split. Neither is in the first-load chunk.

**Accessibility:** labelled inputs, a radio group for the interval, `aria-pressed` on route
cards, `aria-live` results, a text label next to every risk colour, and an `aria-valuetext` on the
slider that includes the clock time.

---

## 3. Backend (proposed)

### 3.1 Project layout

```
backend/
  manage.py
  pyproject.toml                 # uv-managed
  config/                        # Django project
    settings.py                  # env-driven; CORS; cache; DRF throttles
    urls.py                      # /api/ → routing.urls ; /api/health/
    asgi.py / wsgi.py
  routing/                       # Django app: the planning feature
    api/
      serializers.py             # PlanRequestSerializer, response serializers
      views.py                   # PlanRoutesView (async APIView)
      urls.py
    domain/                      # pure Python, no Django or HTTP imports
      models.py                  # dataclasses: Place, Route, Checkpoint, Weather, RiskLevel…
      risk.py                    # classify(weather, load_lb) -> (level, reasons)
      sampling.py                # checkpoints_along(route, interval) with ETAs
      summary.py                 # miles_by_level, average_risk, worst_level
      ranking.py                 # rank(routes) -> ordered routes + reason
      heatmap.py                 # corridor_grid(routes) ; frames(forecasts)
    providers/
      base.py                    # Protocols: Geocoder, Router, WeatherProvider
      ors.py                     # OpenRouteService geocode + directions
      open_meteo.py              # batched hourly forecasts
      http.py                    # shared httpx.AsyncClient, timeouts, retry
    services/
      planner.py                 # plan_routes(request) orchestration
    tests/
      test_risk.py  test_sampling.py  test_ranking.py  test_heatmap.py
      test_planner.py            # with fake providers
      test_api.py                # serializer + view contract, provider failures → 502
```

### 3.2 Domain types

```python
class RiskLevel(IntEnum):
    LOW = 0; MODERATE = 1; HIGH = 2; SEVERE = 3; NO_TRAVEL = 4

@dataclass(frozen=True)
class Weather:
    wind_mph: float
    rain_in_hr: float
    snow_in_hr: float
    temperature_f: float | None
    summary: str

@dataclass(frozen=True)
class RouteGeometry:
    points: list[tuple[float, float]]      # (lat, lng)
    cumulative_miles: list[float]          # per vertex
    cumulative_seconds: list[float]        # per vertex, from provider step durations
```

### 3.3 Risk classification (`domain/risk.py`)

Each condition is bucketed separately. The final level is the **maximum** over all conditions and load rules.

| Condition | Low | Moderate | High | Severe | No Travel |
|-----------|-----|----------|------|--------|-----------|
| Wind (mph) | < 25 | 25 ≤ w < 35 | 35 ≤ w < 45 | 45 ≤ w < 55 | ≥ 55 |
| Rain (in/hr) | < 0.10 | 0.10 ≤ r < 0.25 | 0.25 ≤ r < 0.50 | 0.50 ≤ r ≤ 1.00 | > 1.00 |
| Snow (in/hr) | < 0.5 | 0.5 ≤ s < 1.0 | 1.0 ≤ s < 2.0 | 2.0 ≤ s ≤ 3.0 | > 3.0 |

Load rules, applied after the table:
- wind ≥ 55 → No Travel (already true from the table)
- 45 ≤ wind < 55 **and** load > 30,000 lb → No Travel
- 35 ≤ wind < 45 **and** load > 40,000 lb → Severe

Shared range endpoints (for example rain "0.10–0.25" and "0.25–0.50") go to the **higher** bucket. The exception is the top edge, where the brief says "> 1.00" and "> 3.0" for No Travel. See [ADR-0005](../adr/0005-risk-and-recommendation-rules.md).

`classify()` returns the level plus one reason string per rule that raised it, e.g.
`"No Travel: wind 47 mph with 36,000 lb load"`.

### 3.4 Checkpoint sampling and ETA (`domain/sampling.py`)

1. Sample miles `0, k, 2k, …` and always the destination, for k ∈ {10, 25, 50}.
2. For mile *m*, find the enclosing vertex pair by binary search over `cumulative_miles`. Interpolate the position linearly, and interpolate **elapsed seconds** linearly over `cumulative_seconds`.
3. `eta = departure_time + elapsed`. Using the provider's per-segment durations means slow
   urban sections and fast interstate both move the ETA correctly.
4. Weather for a checkpoint is the forecast hour that **contains** its ETA, i.e.
   `floor(eta to the hour)` in UTC. The response includes the ETA itself, so the frontend can
   show it.

### 3.5 Route summary (`domain/summary.py`)

- Every segment between consecutive checkpoints gets `max(level[i], level[i+1])`. This is conservative: a stretch counts as at least as risky as its worse end.
- `miles_by_level[level] += segment_miles`
- `average_risk = Σ(score × segment_miles) / total_miles`
- `worst_level = max(segment levels)`

The frontend draws its coloured route pieces with the same convention (`lib/segments.ts`).

### 3.6 Ranking (`domain/ranking.py`)

Lexicographic sort key per route:

```python
(miles[NO_TRAVEL], miles[SEVERE], miles[HIGH], average_risk, duration_seconds)
```

No Travel miles come first: a route with any No Travel miles is never preferred over one with only Severe miles. Miles are compared after rounding to 0.1 mi, so float noise can't decide the order. `recommendation_reason` names the first key on which the winner beats the runner-up.

### 3.7 Corridor heatmap (`domain/heatmap.py`)

1. Take the bounding box of all route geometries and pad it by 0.5°.
2. Lay a grid with about 25 km spacing, capped at 400 points (the spacing grows for long trips).
3. Keep only grid points within 60 km of any route. This is the corridor.
4. Fetch hourly forecasts for those points over `[departure_hour, departure_hour + 48h]`. These come from the same weather cache as the checkpoints.
5. `intensity = clamp(max((wind_mph − 15)/40, rain_in_hr/1.0, snow_in_hr/3.0), 0, 1)`, rounded to 3 decimal places. The 0..1 scale matches the frontend gradient: about 0.4 is Moderate, and 1.0 is at or above the No Travel thresholds.

Payload budget: 400 points × 49 frames ≈ 20k numbers, about 120 KB of JSON before gzip.

### 3.8 Providers (`providers/`)

```python
class Geocoder(Protocol):
    async def geocode(self, text: str) -> Place: ...

class Router(Protocol):
    async def routes(self, a: Place, b: Place, n: int = 3) -> list[RouteGeometry]: ...

class WeatherProvider(Protocol):
    async def hourly(self, points: Sequence[tuple[float, float]],
                     start: datetime, end: datetime) -> dict[tuple[float, float], list[Weather]]: ...
```

- **ORS**: `POST /v2/directions/driving-hgv/geojson` with
  `alternative_routes={"target_count": 3, "share_factor": 0.6, "weight_factor": 1.6}` and
  `extra_info` off. Geometry is simplified (Douglas-Peucker, about 50 m) before it is sent to the client. If fewer than 3 routes come back, more are generated by routing through a via-point offset perpendicular to the route's midpoint (±8 % of the straight-line distance).
- **Open-Meteo**: `GET /v1/forecast` with comma-separated `latitude`/`longitude` lists (≤ 100 locations per call), `hourly=wind_speed_10m,rain,snowfall,temperature_2m,weather_code`, `wind_speed_unit=mph`, `precipitation_unit=inch`, `temperature_unit=fahrenheit`, `timezone=UTC`, plus `start_hour`/`end_hour`. Calls run concurrently with a semaphore (4).
- **Cache keys**: `wx:{lat:.2f}:{lng:.2f}:{yyyymmddhh}` with a 30-minute TTL (coordinates rounded to about 1 km). `route:{sha1(origin|dest)}` with a 6-hour TTL. `geo:{normalized text}` with a 7-day TTL.
- **HTTP**: one shared `httpx.AsyncClient` with a 10 s timeout and one retry (jittered back-off) on connection errors, 429 and 5xx. Any other failure raises `ProviderError`, and the view turns that into a 502.

### 3.9 Orchestration (`services/planner.py`)

```text
plan_routes(req):
  origin, dest   = gather(geocoder.geocode(req.origin), geocoder.geocode(req.destination))
  geometries     = router.routes(origin, dest, 3)
  routes         = [sample_checkpoints(g, req.departure, req.interval) for g in geometries]
  grid           = corridor_grid(geometries)
  forecasts      = weather.hourly(all checkpoint points ∪ grid, window covering all ETAs and +48 h)
  for each checkpoint: weather = forecasts[point][hour_of(eta)]; level, reasons = classify(weather, load)
  summaries      = summarise(routes); ranked = rank(routes)
  heatmap        = frames(grid, forecasts, departure, hours=49)
  return PlanResponse(...)
```

### 3.10 Configuration

| Env var | Default | Purpose |
|---------|---------|---------|
| `DJANGO_SECRET_KEY` | required in prod | |
| `DJANGO_DEBUG` | `false` | |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` | frontend origin(s) |
| `ORS_API_KEY` | required | routing and geocoding |
| `REDIS_URL` | unset → local-memory cache | |
| `PLAN_THROTTLE_RATE` | `30/min` | DRF anonymous throttle |

### 3.11 Testing strategy

| Layer | Tests |
|-------|-------|
| `domain/risk.py` | Table-driven cases at every boundary (24.9/25/34.9/35…, 0.099/0.10/0.25/1.00/1.01, snow edges) and each load rule at 30,000 / 30,001 / 40,000 / 40,001 lb |
| `domain/sampling.py` | Interval spacing, destination always included, ETA tracks non-uniform segment speeds |
| `domain/ranking.py` | Each tie-break key decides on its own; No Travel beats Severe; the reason text names the deciding key |
| `services/planner.py` | Fake providers: full plan shape, fewer than 3 routes → fallback, provider error → `ProviderError` |
| `api/` | Serializer validation messages, 400/422/502 mapping, CORS header, throttle |
| Contract | A JSON fixture from the API is type-checked against `frontend/.../types.ts` in CI |

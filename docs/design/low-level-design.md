# Low-level design: Weather-Aware Truck Routing

Companion to the [high-level design](high-level-design.md). Each section says whether it
describes code that is **implemented** or the **accepted design** still being implemented.

---

## 1. API contract

The frontend types in `frontend/src/features/route-planner/api/types.ts` mirror this section.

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
| `origin`, `destination` | 2 to 200 characters after trimming; must differ (ignoring case); must geocode |
| `departure_time` | ISO 8601 with a time zone; from 1 hour in the past to 7 days ahead |
| `load_weight_lb` | Integer from 1 to 80,000 |
| `sample_interval_miles` | 10, 25 or 50 |

Response `200`:

```jsonc
{
  "origin":      { "name": "Denver, CO", "lat": 39.74, "lng": -104.99 },
  "destination": { "name": "Chicago, IL", "lat": 41.88, "lng": -87.63 },
  "departure_time": "2026-12-10T14:00:00Z",
  "load_weight_lb": 36000,
  "sample_interval_miles": 25,
  "recommended_route_id": "b",
  "recommendation_reason": "Route B is recommended: fewest Severe miles (compared with Route A).",
  "routes": [{
    "id": "a", "name": "Route A", "rank": 2,
    "distance_miles": 1003.4, "duration_minutes": 905,
    "geometry": [[39.74, -104.99], "…"],      // [lat, lng], simplified for drawing
    "summary": {
      "miles_by_level": { "low": 600, "moderate": 200, "high": 100, "severe": 103.4, "no_travel": 0 },
      "average_risk": 0.71,                   // mile-weighted, Low 0 … No Travel 4
      "worst_level": "severe"
    },
    "checkpoints": [{
      "index": 0, "lat": 39.74, "lng": -104.99, "mile": 0,
      "eta": "2026-12-10T14:00:00Z",
      "weather": { "wind_mph": 12, "rain_in_hr": 0, "snow_in_hr": 0, "temperature_f": 34, "summary": "Clear" },
      "risk_level": "low",
      "risk_reasons": []
    }]
  }],
  "heatmap": {
    "bounds": [[36.2, -105.5], [44.9, -87.1]], // [[south, west], [north, east]], outer edges
    "rows": 18, "cols": 34,
    "hours": 49,                              // frame 0 = departure hour … 48
    "levels": [[null, 0, 1, "…"]]             // levels[hour][row * cols + col]; row 0 = north
  },
  "data_sources": [
    { "role": "routing", "name": "TomTom Routing API", "url": "https://www.tomtom.com" },
    { "role": "weather", "name": "Open-Meteo", "url": "https://open-meteo.com" }
  ],
  "notices": []                               // plain-language notes the UI shows with the results
}
```

Heatmap rows are evenly spaced in Web Mercator y, so the grid can be stretched over `bounds` as
one image without distortion. Empty cells (`null`) are outside the corridor.

Errors are `{"detail": "<a message the driver can read>"}`. A 400 also carries `errors`, keyed
by field.

| Status | When |
|--------|------|
| 400 | Validation failed |
| 422 | A place could not be found, or no drivable route exists |
| 429 | The per-IP throttle was exceeded |
| 502 | A provider failed or timed out after one retry |
| 503 | A provider is over its quota or busy |

### `GET /api/health/`

Returns `{"status": "ok"}`. Used by the host's health check.

---

## 2. Frontend (implemented)

```
frontend/src/
  app/
    page.tsx                  renders <RoutePlanner/>
    error.tsx                 fallback for unexpected rendering errors, with "Try again"
    globals.css               Tailwind, map focus ring, slider sizing, reduced motion
  features/route-planner/
    api/
      types.ts                wire contract (section 1)
      client.ts               planRoutes(): fetch, readable PlanError messages
      errors.ts               PlanError
      demo/                   temporary demo generator (ADR-0009), removed when the API is connected
    hooks/
      usePlanRoutes.ts        owns the in-flight request: abort, late-response guard, retry
      useForecastPlayback.ts  owns the play timer
      useKeyboardShortcuts.ts document key listener; the shortcuts on/off preference
    components/
      RoutePlanner.tsx        page layout and state, shortcut handlers, live status
      PlannerForm.tsx         trip form, per-field validation
      RouteList.tsx           ranked route cards (radio group)
      CheckpointTable.tsx     every checkpoint as text, with "show on map"
      RouteSwitcher.tsx       compact route picker over the map on small screens
      RouteMap.tsx            Leaflet map, routes, checkpoints, view control
      WeatherHeatmapLayer.tsx canvas image overlay for the heatmap
      ForecastPanel.tsx       legend, heatmap toggle, play/pause, hour slider
      ShortcutsDialog.tsx     native modal dialog listing the shortcuts
      RiskBadge.tsx           colour dot plus label
    lib/
      geo.ts                  distances, points along a line, Web Mercator
      risk.ts                 level scores, labels, colours
      segments.ts             splits a route into risk-coloured pieces
      heatmapImage.ts         heatmap levels to RGBA pixels
      shortcuts.ts            shortcut list and the typing-target filter
      radioGroup.ts           arrow-key handling for radio groups
      format.ts, motion.ts    formatting; reduced-motion helpers
```

### State ownership

| State | Owner | Notes |
|-------|-------|-------|
| Request lifecycle (`result`, `pending`, `error`) | `usePlanRoutes` | A new submit aborts the previous request, and late responses are dropped. The last good plan stays visible while a new one loads or fails. `retry()` repeats the last request. The request is aborted on unmount. |
| Selected route | `RoutePlanner` | Stored together with its plan, so a new plan selects its recommended route without an effect. |
| Map view requests ("fit routes", "show checkpoint") | `RoutePlanner` | Also stored with their plan and a sequence number, so a request is never replayed for a different plan. |
| Forecast hour, heatmap visibility | `RoutePlanner` | Reset to hour 0 on each submit. Hiding the heatmap stops playback. |
| Play timer | `useForecastPlayback` | One `setInterval` with cleanup. Moving the slider stops playback. |
| Heatmap overlay and canvas | `WeatherHeatmapLayer` | Recreated when the plan or visibility changes. A slider step only redraws the canvas. |
| Map size | `RouteMap` | A `ResizeObserver` calls `invalidateSize` when the layout changes the container's size. |
| Shortcuts on/off | `useShortcutsEnabled` | Saved in `localStorage`, shared through `useSyncExternalStore`. |

### Rendering performance

- All routes and markers share one canvas renderer.
- `RouteLayers` is memoised, so a slider step re-renders the map component but skips the routes.
- The heatmap is a canvas with one pixel per cell, stretched over the grid with smoothing. Pixel
  frames are computed once per plan, and a slider step calls `putImageData` once.
- Measured with the Performance API on the development build: a slider step, including the React
  re-render and the canvas redraw, took 7.6 ms on average (95th percentile 12.7 ms, 98 steps).
- Leaflet loads through `next/dynamic` with `ssr: false`, so it is not in the initial JavaScript.

### Map navigation

- "Fit routes" and new plans fly to the routes' bounds. Padding keeps the routes clear of the
  overlays, which are measured at the moment of fitting.
- "Show on map" for a checkpoint flies to it (at least zoom 9) and opens its details.
- Zoom moves in 0.25 steps, and tiles keep a buffer of four rows around the view for smoother
  panning. Under reduced motion, every move is instant.

### Keyboard, screen readers and phones

| Key | Action |
|-----|--------|
| `?` | Show the shortcuts dialog |
| `/` | Edit the origin |
| `1`, `2`, `3` | Select the route with that rank |
| `[`, `]` | Move the forecast one hour back or forward |
| `p` | Play or pause the forecast |
| `h` | Show or hide the heatmap |
| `f` | Fit all routes on the map |
| `m` | Move focus to the map, where arrow keys pan and `+`/`-` zoom |

Shortcuts are ignored while typing in a field, with Ctrl, Alt or ⌘ held, and while a dialog is
open. They can be turned off in the dialog. The other accessibility and layout rules are listed
in [ADR-0010](../adr/0010-accessibility-and-responsive-layout.md).

---

## 3. Backend (accepted design; implementation in progress)

### 3.1 Layout

```
backend/
  manage.py, pyproject.toml, uv.lock, .env.example
  config/                     settings (environment-driven), urls, wsgi, asgi
  planning/                   the planning feature (a Django app)
    api/                      serializers, view, URLs, exception-to-response mapping
    domain/                   pure Python: no Django or HTTP imports
      models.py               dataclasses: Place, RouteGeometry, Weather, Checkpoint, PlannedRoute
      geo.py                  distances, interpolation, simplification, Web Mercator
      risk.py                 classify(weather, load) -> level and reasons
      sampling.py             checkpoints and their ETAs
      summary.py              miles by level, average risk, worst level
      ranking.py              rank routes and explain the recommendation
      alternatives.py         via points and route overlap
      heatmap.py              corridor grid and hourly levels
    providers/                HTTP adapters behind Protocols
      base.py                 Geocoder, Router, WeatherProvider; ProviderError and friends
      http.py                 shared httpx client: timeouts, one retry, User-Agent
      tomtom.py               TomTom geocoding and truck routing
      osrm.py, nominatim.py   keyless development fallback
      open_meteo.py           batched hourly forecasts
      factory.py              picks providers from the settings
    services/
      planner.py              orchestration: plan_routes(request) -> response
    tests/
```

### 3.2 Checkpoints and ETAs

1. Each route geometry carries the cumulative miles and the cumulative driving seconds at every
   point. TomTom's guidance gives elapsed time at each maneuver. OSRM gives the duration of every
   segment. Between known times, time is interpolated by distance.
2. Checkpoints are placed at miles 0, k, 2k, … and always at the destination, for k = 10, 25 or 50.
3. `eta = departure_time + elapsed seconds at that mile`.
4. A checkpoint uses the forecast hour that contains its ETA, in UTC.

### 3.3 Risk, summary and ranking

- `classify()` implements the table and load rules of
  [ADR-0006](../adr/0006-risk-classification.md) and returns the level with one reason per
  condition above Low.
- Each stretch between consecutive checkpoints takes the worse level of its two ends. The
  summary adds up miles by level, the mile-weighted average risk and the worst level.
- Routes are sorted by No Travel miles, Severe miles, High miles, average risk and then travel
  time, with miles rounded to 0.1 ([ADR-0007](../adr/0007-route-ranking.md)). The reason names
  the first criterion on which the winner beats the runner-up.

### 3.4 Up to three distinct routes

1. Ask the router for alternatives (TomTom: `maxAlternatives=2`; OSRM: `alternatives=2`).
2. If fewer than three distinct routes come back, route through a via point offset sideways from
   the fastest route's midpoint, at +12 %, −12 %, +25 % and then −25 % of the straight-line
   distance, until there are three.
3. Keep a candidate only if its travel time is at most 1.5 times the fastest route's, and at most
   80 % of its sampled points lie within 2 miles of a route already kept.
4. Name routes A, B and C in the order they were found (A is the provider's primary route).

### 3.5 Heatmap

1. Bounding box of all routes, padded by 0.5°.
2. Square cells in Web Mercator, at most 48 on the long side.
3. Cells whose centre is more than 40 miles from every route are empty (`null`).
4. While more than 200 cells are inside the corridor, make the cells larger.
5. Forecasts for the inside cells, for the 49 hours from the departure hour, classified with the
   plan's load weight.

### 3.6 Weather requests

- Checkpoint coordinates are rounded to 0.05° and de-duplicated before the request. Heatmap
  cells are added to the same request list.
- Open-Meteo `GET /v1/forecast` with comma-separated `latitude` and `longitude` lists (at most
  100 per request), `hourly=wind_speed_10m,rain,showers,snowfall,temperature_2m,weather_code`,
  `wind_speed_unit=mph`, `precipitation_unit=inch`, `temperature_unit=fahrenheit`,
  `timezone=GMT`, `timeformat=unixtime` and whole-day `start_date`/`end_date`.
- At most four requests run at a time. Each location's series is cached for 30 minutes, keyed by
  rounded coordinates and date range.
- Rain is `rain + showers`. Snow is `snowfall`, which Open-Meteo returns in inches with
  `precipitation_unit=inch`. The summary text comes from the WMO `weather_code`.

### 3.7 Providers and HTTP

```python
class Geocoder(Protocol):
    def geocode(self, text: str) -> Place: ...

class Router(Protocol):
    def routes(self, origin: Place, destination: Place, *, via: Place | None = None,
               alternatives: int, departure: datetime, gross_weight_lb: int) -> list[RouteGeometry]: ...

class WeatherProvider(Protocol):
    def hourly(self, points: Sequence[tuple[float, float]], start: date, end: date
               ) -> dict[tuple[float, float], HourlySeries]: ...
```

- One shared `httpx.Client` with a 5-second connect timeout and a 20-second read timeout.
  Connection errors, timeouts and HTTP 5xx are retried once after a short pause. HTTP 429 raises
  `ProviderBusy` (503). Other failures raise `ProviderError` (502). Not-found results raise
  `PlaceNotFound` or `NoRouteFound` (422).
- Every request sends `HTTP_USER_AGENT` (configurable), as the OSRM and Nominatim policies
  require.
- Nominatim requests are spaced at least one second apart across the whole process.
- Caching: geocodes for 7 days, routes for 30 minutes (keyed by both places, gross weight,
  departure hour and via point), forecasts for 30 minutes.

### 3.8 Configuration

| Environment variable | Default | Purpose |
|----------------------|---------|---------|
| `DJANGO_SECRET_KEY` | development key | Required in production |
| `DJANGO_DEBUG` | `false` | |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` | Frontend origins allowed to call the API |
| `TOMTOM_API_KEY` | unset | Unset: use the OSRM and Nominatim development fallback |
| `TRUCK_TARE_WEIGHT_LB` | `35000` | Empty truck weight added to the load for routing |
| `HTTP_USER_AGENT` | `weather-aware-truck-routing/0.1` | Identifies the app to providers; add contact details when hosting |
| `REDIS_URL` | unset | Unset: local-memory cache |
| `PLAN_THROTTLE_RATE` | `20/min` | Plans per IP address |

### 3.9 Testing

| Area | Tests |
|------|-------|
| `domain/risk.py` | Every threshold boundary and every load rule boundary ([ADR-0006](../adr/0006-risk-classification.md)) |
| `domain/sampling.py` | Interval spacing, the destination is always included, ETAs follow uneven speeds |
| `domain/summary.py`, `ranking.py` | Stretch attribution, each sort criterion deciding alone, No Travel before Severe, reason text |
| `domain/alternatives.py` | Overlap detection and via-point placement |
| `domain/heatmap.py` | Bounds cover the routes, empty cells outside the corridor, the 200-cell budget |
| `providers/` | Request parameters and response parsing with `httpx.MockTransport`; errors mapped to the right exception |
| `services/planner.py` | A full plan with fake providers; filling up to three routes; the location budget |
| `api/` | Validation messages and the 400, 422, 429, 502 and 503 responses |

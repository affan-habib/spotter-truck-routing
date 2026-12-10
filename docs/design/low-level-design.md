# Low-level design: Weather-Aware Truck Routing

Companion to the [high-level design](high-level-design.md). It describes the implemented code:
the API contract (section 1), the frontend (section 2) and the backend (section 3).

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
  "time_zone": "America/Denver",            // the origin's IANA zone; null if the lookup failed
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
      "weather": { "wind_mph": 12, "wind_from_degrees": 270, "rain_in_hr": 0, "snow_in_hr": 0, "temperature_f": 34, "summary": "Clear" },
      "risk_level": "low",
      "risk_reasons": []
    }]
  }],
  "heatmap": {
    "bounds": [[36.2, -105.5], [44.9, -87.1]], // [[south, west], [north, east]], outer edges
    "rows": 18, "cols": 34,
    "hours": 49,                              // frame 0 = the clock hour of departure … 48
    "levels": [[null, 0, 1, "…"]]             // levels[hour][row * cols + col]; row 0 = north
  },
  "data_sources": [                         // for attribution; names depend on the providers in use
    { "role": "routing", "name": "TomTom Routing API (truck)", "url": "https://www.tomtom.com" },
    { "role": "geocoding", "name": "TomTom Search API", "url": "https://www.tomtom.com" },
    { "role": "weather", "name": "Open-Meteo (CC BY 4.0)", "url": "https://open-meteo.com" }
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
| 400 | Validation failed; `errors` lists the messages by field |
| 422 | A place could not be found, no drivable route exists, or both places are the same |
| 429 | The per-IP throttle was exceeded |
| 502 | A provider failed or timed out after one retry |
| 503 | A provider is over its quota or busy |
| 500 | An unexpected error; the response is still JSON with a `detail` |

### `POST /api/places/suggest/`

Names for a partly typed origin or destination, best first, at most five. `{"q": "dal"}` returns:

```json
{ "suggestions": ["Dallas, TX", "Dalton, GA"] }
```

`q` has up to 200 characters; fewer than three letters return an empty list. It is in the body, so
typed addresses stay out of access logs. When the day's lookups are used up, the answer is a 503. Errors use the same
format and status codes as above ([ADR-0012](../adr/0012-place-suggestions.md)).

### `POST /api/places/locate/`

The name of the place at a position: `{"lat": 39.74, "lng": -104.99}` returns
`{"name": "Denver, CO"}`. The position is in the body, so it stays out of access logs. Outside the
United States the answer is a 422 with a message for the driver. It shares the suggestions' throttle.

### `GET /api/health/`

Returns `{"status": "ok"}`. Used by the host's health check.

---

## 2. Frontend (implemented)

```
frontend/src/
  app/
    page.tsx                  renders <RoutePlanner/>
    error.tsx                 fallback for unexpected rendering errors, with "Try again"
    layout.tsx                metadata, link preview and the Inter web font
    opengraph-image.tsx       the picture in link previews, drawn at build time
    robots.ts, sitemap.ts     for search engines
    icon.svg, favicon.ico, apple-icon.png
    globals.css               Tailwind, focus ring, map markers, trip slider, reduced motion
  lib/site.ts                 the site's name, description and public address
  features/route-planner/
    api/
      types.ts                wire contract (section 1)
      client.ts               planRoutes(): POST to the API, 60 s timeout, readable PlanError messages
      places.ts               suggestPlaces(): names for a partly typed place; placeAt(): the name of a position
      errors.ts               PlanError, which says whether sending the same trip again can help
    hooks/
      usePlanRoutes.ts        owns the in-flight request: abort, late-response guard, retry
      useCurrentLocation.ts   the driver's position from the browser, and the name of the place there
      usePlaceSuggestions.ts  waits for a pause in typing and keeps only the latest search
      useTrip.ts              a plan's routes, the selected one, the truck and map requests
      useTripForm.ts          whether the trip form is open, and focus when it opens and folds
      useTripPlayback.ts      owns the moment shown and the animation that advances it
      useKeyboardShortcuts.ts document key listener; the shortcuts on/off preference
    components/
      RoutePlanner.tsx        page layout, shortcut handlers, live status
      PlanAlert.tsx           a failed plan, with "Try again" when that can help
      ResultsSkeleton.tsx     stands in for the route cards while loading
      MapControls.tsx         heatmap switch, "Show all routes" and the legend, over the map
      TripSummary.tsx         the planned trip in short, with "Edit trip"
      PlannerHeader.tsx       title and the shortcuts button
      PlannerForm.tsx         trip form; shows each field's error and focuses the first one
      PlaceField.tsx          place input with suggestions (combobox)
      DepartureField.tsx      shows when the trip leaves, and opens the picker
      DeparturePicker.tsx     leave now, or scroll to a day and a time in quarter hours
      Wheel.tsx               one scrolling column of the picker (listbox)
      FieldIcon.tsx           the icon inside a form field
      IntervalField.tsx       every 10, 25 or 50 miles, on one line (radio group)
      PlanNotes.tsx           the API's notices and the data-source credits
      RouteList.tsx           ranked route cards (radio group)
      CheckpointList.tsx      every checkpoint as text, folded until asked for
      RouteSwitcher.tsx       compact route picker above the map on small screens
      RiskStrip.tsx           a route's risk from start to end as one bar
      RouteMap.tsx            Leaflet map, routes, checkpoints, view control
      MapMarkers.tsx          truck, route labels, origin and destination
      WeatherHeatmapLayer.tsx canvas image overlay for the heatmap
      PlaybackBar.tsx         play/pause, speed, the 0–48 hour trip slider
      TruckPanel.tsx          the current checkpoint: weather, risk and reasons, and the next hazard
      WeatherScene.tsx        the weather at the truck as a picture that moves while playing
      RiskLegend.tsx          the risk colours
      ShortcutsDialog.tsx     native modal dialog listing the shortcuts
      RiskBadge.tsx           colour dot plus label
    lib/
      geo.ts                  distances, points along a line, Web Mercator
      risk.ts                 level scores, labels, colours
      segments.ts             splits a route into risk-coloured pieces
      playback.ts             truck position, heatmap frame and next hazard at a moment
      tripTime.ts             times in the origin's zone
      weatherScene.ts         what the weather picture shows, and the drawing
      worstWeather.ts         one line on a route's worst weather and where it starts
      routeStyle.ts           route colours and where their labels go
      mapPanel.ts             finds, focuses and scrolls to the map
      layout.ts               whether the page is in its small-screen layout
      heatmapImage.ts         heatmap levels to RGBA pixels
      shortcuts.ts            shortcut list and the typing-target filter
      tripForm.ts             trip validation with the API's limits
      departure.ts            the days and quarter hours a trip can leave at
      radioGroup.ts           arrow-key handling for radio groups
      format.ts, motion.ts    formatting; reduced-motion helpers
```

Unit tests (`*.test.ts`) sit beside the code they test.

### Talking to the API

- The API address comes from `NEXT_PUBLIC_API_URL`, which is fixed at build time. The
  development server falls back to `http://localhost:8000/api`; a production build without it
  says that the site is not connected.
- The place fields start empty and suggest names after three letters and a 250 ms pause. The list
  also says when it is searching, finds nothing or is not available.
- An empty origin offers "Use my current location". The browser asks for permission only after
  that choice, and the field is filled with the name of the place, as if it were typed. Any
  failure is explained under the field.
- The form checks each field before sending, with the API's limits: both places, two different
  places, a departure from an hour ago to seven days ahead, and a load of 1 to 80,000 lb. This
  also catches a tab left open for hours, whose scheduled departure has passed. "Leave now" is
  the time at which the trip is submitted.
- After 8 seconds of waiting, the page says that it is still working and why it can take long. A
  plan that takes over 90 seconds is abandoned with a message. Cancelling a plan by
  submitting a new one shows no error.
- The API's `detail` message is shown as it is. "Try again" appears only when sending the same
  trip again can help: a network failure, a timeout, a 429 or a 5xx. After a 400 or 422 the
  trip itself has to change.
- The API's `notices` appear above the map, and its `data_sources` are credited below
  the route cards, as Open-Meteo's CC BY 4.0 licence and OpenStreetMap's attribution require.

### State ownership

| State | Owner | Notes |
|-------|-------|-------|
| Request lifecycle (`plan`, `pending`, `error`) | `usePlanRoutes` | A new submit aborts the previous request, and late responses are dropped. The last good plan stays visible while a new one loads. A failure clears it, so old routes are never read as the answer to the trip that failed. `error` holds the message and whether a retry can help; `retry()` repeats the last request. The request is aborted on unmount. |
| Selected route | `useTrip` | Stored together with its plan, so a new plan selects its recommended route without an effect. |
| Map view requests ("show all routes", "show checkpoint") | `useTrip` | Also stored with their plan and a sequence number, so a request is never replayed for a different plan. |
| Moment shown, playing, speed | `useTripPlayback` | Hours after departure, advanced with `requestAnimationFrame`. Reset to 0 on each submit and for each new plan. Moving the slider stops playback; Play after arrival starts over ([ADR-0011](../adr/0011-trip-playback-and-trip-time-zone.md)). |
| Truck position, weather, next hazard | derived | Calculated from the selected route's checkpoints and the moment shown; never stored. |
| Whether the trip form is open | `useTripForm` | Stored with the plan being edited, so a new plan folds the form away. |
| Whether the map shows all routes | `RoutePlanner` | Reported by `RouteMap` after each move. "Show all routes" appears only when it would change something. |
| Heatmap visibility | `RoutePlanner` | Independent of playback. |
| Heatmap overlay and canvas | `WeatherHeatmapLayer` | Recreated when the plan or visibility changes. The canvas is redrawn only when the hour changes. |
| Map size | `RouteMap` | A `ResizeObserver` calls `invalidateSize` when the layout changes the container's size. |
| Shortcuts on/off | `useShortcutsEnabled` | Saved in `localStorage`, shared through `useSyncExternalStore`. |

### Rendering performance

- All routes and markers share one canvas renderer.
- `RouteLayers` is memoised, so playback re-renders the map component but skips the routes. The
  truck is moved directly on its Leaflet marker.
- The heatmap is a canvas with one pixel per cell, stretched over the grid with smoothing. Pixel
  frames are computed once per plan, and a new hour calls `putImageData` once.
- Measured on the development build (headless Chromium, 1440×900, stub data): over 400 frames of
  playback the time between frames was 16.7 ms on average and at most 16.8 ms, so none was
  dropped.
- Leaflet loads through `next/dynamic` with `ssr: false`, so it is not in the initial JavaScript.

### Weather picture

The current checkpoint is shown as a small canvas picture (`WeatherScene`) with one sentence that
says the same, so nothing depends on seeing it. Rain and snow fall harder in heavier weather, the
wind lines get faster and longer with the wind, and everything moves the way the wind blows, as
seen from the south. The sky is dark when the sun is down at that place and hour. It moves only
while the trip is playing, and never under reduced motion. An arrow beside the truck on the map
points where the wind blows, from 10 mph.

### Map navigation

- "Show all routes" and new plans fly to the routes' bounds. Padding keeps the routes clear of the
  overlays, which are measured at the moment of fitting.
- Choosing a checkpoint in the list moves the truck there. The map pans only when that point is
  out of view, and keeps its zoom.
- Zoom moves in 0.25 steps, and tiles keep a buffer of four rows around the view for smoother
  panning. Under reduced motion, every move is instant.

### Keyboard, screen readers and phones

| Key | Action |
|-----|--------|
| `?` | Show the shortcuts dialog |
| `/` | Edit the origin |
| `1`, `2`, `3` | Select the route with that rank |
| `[`, `]` | Move the truck and the forecast one hour back or forward |
| `p` | Play or pause the trip |
| `h` | Show or hide the heatmap |
| `f` | Show all routes on the map |
| `m` | Move focus to the map, where arrow keys pan and `+`/`-` zoom |

Shortcuts are ignored while typing in a field, with Ctrl, Alt or ⌘ held, and while a dialog is
open. They can be turned off in the dialog, which opens from the header.
The other accessibility and layout rules are listed
in [ADR-0010](../adr/0010-accessibility-and-responsive-layout.md) and
[ADR-0013](../adr/0013-one-page-on-small-screens.md).

### Tests

- **Unit tests** (`npm test`, Vitest) cover the API client's messages, retries, cancellation and
  timeout, trip validation, geometry, playback, trip times, the worst weather's wording, route
  labels, the heatmap image and the shortcuts.
- **End-to-end tests** (`npm run test:e2e`, Playwright) drive the production build in Chromium
  against the real Django API. `playwright.config.ts` starts three servers on ports that avoid
  the development ones: a provider stub, the API with its provider base URLs pointing at the
  stub, and the frontend built into `.next-e2e`.
- The stub (`e2e/support/provider-stub.mjs`) answers like TomTom and Open-Meteo, computed from
  each request, so the results do not depend on the date. It places a 30-hour snowstorm on the
  direct Denver–Chicago route, so the fastest route is not the recommended one and the heatmap
  changes over the hours. It also serves blank map tiles, and tests can arm it to fail requests.
- The journeys: a plan with its recommendation and credits; choosing routes by mouse, arrow keys
  number keys and the map labels; driving the truck into the storm; times in the origin's zone;
  playback with reduced motion; the slider, `[`, `]`, Play and the heatmap toggle; the
  checkpoint list and the truck in step; picking suggested places with mouse and keyboard; starting at the driver's own position; the shortcuts dialog and its off switch; form validation, including a
  departure that has passed; recovery from a provider failure with "Try again"; an unknown
  place, which offers no retry and clears the last plan; and the phone layout, where results
  come into view.
- GitHub Actions (`.github/workflows/ci.yml`) runs the backend, frontend and end-to-end checks on
  every pull request and on `main`.
- One test tagged `@live` plans a trip with the real providers. It runs only with `E2E_LIVE=1`.

---

## 3. Backend (implemented)

### 3.1 Layout

```
backend/
  manage.py, pyproject.toml, uv.lock, .env.example
  config/                     settings (environment-driven), urls, wsgi, asgi
  planning/                   the planning feature (a Django app without models)
    api/
      serializers.py          request validation and the response format
      views.py                the plan and health endpoints; one planner per process
      exceptions.py           errors to JSON responses with readable messages
    domain/                   pure Python: no Django or HTTP imports
      models.py               dataclasses: Place, Weather, HourlySeries, RouteGeometry, Checkpoint, …
      geo.py                  distances, interpolation, simplification, Web Mercator, PointIndex
      risk.py                 classify(weather, load) -> level and reasons
      sampling.py             checkpoints and their ETAs
      summary.py              miles by level, average risk, worst level
      ranking.py              rank routes and explain the recommendation
      alternatives.py         via points and route overlap
      heatmap.py              corridor grid and hourly levels
    providers/                HTTP adapters behind Protocols
      base.py                 Geocoder, Router, WeatherProvider; DataSource; error types
      http.py                 shared httpx client: timeouts, one retry, User-Agent, request spacing
      tomtom.py               TomTom geocoding and truck routing
      osrm.py, nominatim.py   keyless development fallback
      open_meteo.py           batched hourly forecasts
      cached.py               caching wrappers that implement the same Protocols
      factory.py              picks providers from the settings
    services/
      planner.py              orchestration: Planner.plan(request) -> Plan
    tests/                    unit, adapter (httpx.MockTransport), planner and API tests
```

### 3.2 Checkpoints and ETAs

1. Each route geometry carries the cumulative miles and the cumulative driving seconds at every
   point. TomTom's route progress (`extendedRouteRepresentation=travelTime`) gives the elapsed
   time at points along the route; if its indices do not fit the points, each leg's end is used
   instead. OSRM gives the duration of every segment, scaled so the durations add up to the
   route's total, which includes turns. Between known times, time is interpolated by distance.
2. Checkpoints are placed at miles 0, k, 2k, … and always at the destination, for k = 10, 25 or 50.
   A regular checkpoint less than half a mile before the destination is dropped.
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
3. Keep a candidate, including the provider's own alternatives, only if its travel time is at
   most 1.5 times the fastest route's and less than 80 % of its points (sampled every mile) lie
   within 2 miles of a route already kept.
4. A via request that finds no route or fails is skipped. If the provider is over its quota,
   the search stops. A plan with fewer than three routes carries a notice.
5. Name routes A, B and C in the order they were found (A is the provider's primary route).

### 3.5 Heatmap

1. Bounding box of all routes, padded by 0.5°.
2. Square cells in Web Mercator, at most 48 on the long side.
3. Cells whose centre is more than 40 miles from every route are empty (`null`).
4. While more than 200 cells are inside the corridor, make the cells larger.
5. Forecasts for the inside cells, for the 49 hours from the departure hour, classified with the
   plan's load weight.

### 3.6 Weather requests

- Checkpoint coordinates are rounded to 0.05° and de-duplicated before the request. If they
  would need more than 300 locations, the rounding step doubles (0.1°, 0.2°, …) until they fit.
  Heatmap cells are added to the same request list, so a plan needs at most about 500
  locations.
- Open-Meteo `GET /v1/forecast` with comma-separated `latitude` and `longitude` lists (at most
  100 per request), `hourly=wind_speed_10m,wind_direction_10m,rain,showers,snowfall,temperature_2m,weather_code`,
  `wind_speed_unit=mph`, `precipitation_unit=inch`, `temperature_unit=fahrenheit`,
  `timezone=GMT`, `timeformat=unixtime` and whole-day `start_date`/`end_date`.
- The origin's zone comes from one small request with `timezone=auto`, run beside the forecasts
  and cached for 7 days. It gets a 3-second timeout and no retry, because it only labels times. If
  it fails, `time_zone` is `null` and the plan is still returned.
- At most four requests run at a time. Each location's series is cached for 30 minutes, keyed by
  rounded coordinates and date range.
- Hour *i* runs from reading *i* to reading *i + 1*. Rain (`rain + showers`) and snow
  (`snowfall`, in inches with `precipitation_unit=inch`) are reported as the amount over the
  preceding hour, so hour *i* takes reading *i + 1*. Wind is a reading at an instant, so the hour
  takes the higher of its two ends, with that end's direction. Missing values (`null`) count as zero. The summary text
  comes from the WMO `weather_code` at the end of the hour.

### 3.7 Providers and HTTP

```python
class Geocoder(Protocol):
    source: DataSource
    def geocode(self, query: str) -> Place: ...
    def name_at(self, point: LatLng) -> str: ...   # raises OutsideCoverage outside the US

class Router(Protocol):
    source: DataSource
    notice: str | None                     # shown with every plan, e.g. the development fallback
    def routes(self, origin: LatLng, destination: LatLng, *, via: LatLng | None = None,
               alternatives: int = 0, departure: datetime,
               gross_weight_lb: int) -> list[RouteGeometry]: ...

class WeatherProvider(Protocol):
    source: DataSource
    def hourly(self, points: Sequence[LatLng], first_day: date,
               last_day: date) -> list[HourlySeries]: ...   # one series per point, same order
```

- One shared `httpx.Client` with a 5-second connect timeout and a 20-second read timeout.
  Connection errors, timeouts and HTTP 5xx are retried once after a short pause. HTTP 429 raises
  `ProviderBusy` (503). Other failures raise `ProviderError` (502). Not-found results raise
  `PlaceNotFound` or `NoRouteFound` (422).
- Suggestions and position lookups get 3 seconds and no retry, so a slow provider cannot hold the
  server's threads. Nominatim, in the development fallback, gets 8 seconds to name a position. With TomTom they also share a daily budget for all visitors (`DailyBudget`),
  which keeps the rest of the quota for planning. A plan's own geocodes are never refused.
- Every request sends `HTTP_USER_AGENT` (configurable), as the OSRM and Nominatim policies
  require.
- Nominatim and OSRM demo server requests are each spaced at least one second apart within a
  process.
- Error messages are written for the driver. The technical detail (status code, provider error
  code) goes to the log, never the request URL, which holds the TomTom key.
- Caching: geocodes for 7 days, routes for 30 minutes (keyed by both places, gross weight,
  departure hour and via point), forecasts for 30 minutes.

### 3.8 Configuration

| Environment variable | Default | Purpose |
|----------------------|---------|---------|
| `DJANGO_SECRET_KEY` | development key | Required in production |
| `DJANGO_DEBUG` | `false` | In debug mode CORS also allows any localhost port |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` | Frontend origins allowed to call the API |
| `TOMTOM_API_KEY` | unset | Unset: use the OSRM and Nominatim development fallback |
| `TRUCK_TARE_WEIGHT_LB` | `35000` | Empty truck weight added to the load for routing |
| `HTTP_USER_AGENT` | `weather-aware-truck-routing/0.1` | Identifies the app to providers; add contact details when hosting |
| `REDIS_URL` | unset | Unset: local-memory cache |
| `PLAN_THROTTLE_RATE` | `20/min` | Plans per IP address |
| `SUGGEST_THROTTLE_RATE` | `30/min` | Place suggestion and position requests per IP address |
| `PLACE_LOOKUP_DAILY_LIMIT` | `800` | Suggestions and position lookups sent to TomTom per UTC day, for all visitors; per process without Redis |
| `TRUSTED_PROXY_COUNT` | `0` | Proxies in front of the app, so throttling sees the client's address |
| `TOMTOM_BASE_URL` | `https://api.tomtom.com` | Provider base URLs. End-to-end tests point them at a local stub. |
| `OSRM_BASE_URL` | `https://router.project-osrm.org` | |
| `NOMINATIM_BASE_URL` | `https://nominatim.openstreetmap.org` | |
| `OPEN_METEO_BASE_URL` | `https://api.open-meteo.com` | |
| `OPEN_METEO_GEOCODING_BASE_URL` | `https://geocoding-api.open-meteo.com` | Suggestions without a TomTom key |

A local `.env` file is read at start-up; variables already set in the environment win.

### 3.9 Testing

`uv run pytest` runs 155 tests in about a second, with no network calls.

| File | What it covers |
|------|----------------|
| `test_risk.py` | Every threshold boundary and every load-rule boundary ([ADR-0006](../adr/0006-risk-classification.md)) |
| `test_geo_and_sampling.py` | Distances, time interpolation, simplification, the point index, checkpoint spacing, ETAs at uneven speeds |
| `test_summary_and_ranking.py` | Stretch attribution, the mile-weighted average, each criterion deciding alone, invisible differences, ties, reasons |
| `test_alternatives_and_heatmap.py` | Via points, overlap, distinctness, grid bounds and square cells, the corridor, the 200-cell budget, hourly frames with load rules |
| `test_providers.py` | Request parameters and parsing for every provider with `httpx.MockTransport`, retries, rate limits, error mapping, caching, configured base URLs |
| `test_planner.py` | Full plans with in-memory providers: the recommendation, arrival-hour forecasts, the via fallback, notices, the forecast window, the location budget |
| `test_api.py` | The response contract, validation messages, 422, 502, 503 and 500 responses, throttling, CORS, health |

# High-level design: Weather-Aware Truck Routing

Status: implemented. The frontend plans every trip through the Django API, which follows the
accepted [ADRs](../adr/README.md). The [low-level design](low-level-design.md) describes the
code.

## 1. Problem

A truck driver enters an origin, a destination, a departure time and a load weight. The system:

1. returns up to **three route options**,
2. checks the weather on each route at the time the truck is **expected to be there**,
3. rates the risk with the brief's wind, rain, snow and load-weight rules,
4. recommends the safest route, using travel time to break ties, and
5. shows everything on a map with a **0–48 hour weather heatmap** of the trip corridor.

Grading weights in the brief:

| Weight | Area | Where it lives |
|--------|------|----------------|
| 40 % | Routes, weather, risk and the recommendation | Backend domain layer |
| 40 % | UI, map and heatmap smoothness and performance | Frontend map, heatmap and layout |
| 15 % | Code quality | Both |
| 5 % | Documentation and walkthrough | `docs/`, Loom video |

## 2. Goals and non-goals

**Goals**

- Correct, explainable risk: every checkpoint lists the rules that raised its level.
- A deterministic recommendation that follows the brief's order of preference.
- A map that stays smooth while the truck and the forecast play through the trip.
- Clear loading, error and empty states, including readable errors when a provider fails.
- Usable with the keyboard alone, with a screen reader and on a phone.

**Non-goals**

- Building a routing engine or a weather model. Third-party APIs are allowed and used.
- User accounts, saved trips or live re-routing while driving.
- Native mobile apps. The web app is responsive instead.

## 3. System context

```mermaid
flowchart LR
  Driver((Driver)) -->|browser| FE[Next.js frontend]
  FE -->|POST /api/routes/plan/| API[Django planning API]
  FE -->|map tiles| Tiles[Tile server]
  API -->|geocoding and truck routes| TomTom[TomTom APIs]
  API -.->|development only, no key| OSM[OSRM demo server and Nominatim]
  API -->|hourly forecasts, many locations per request| OM[Open-Meteo]
  API <-->|provider responses| Cache[(Django cache)]
```

| Component | Responsibility |
|-----------|----------------|
| **Next.js frontend** | Trip form, place suggestions, ranked route cards, checkpoint list, Leaflet map, heatmap overlay, trip playback with the conditions at the truck, keyboard shortcuts |
| **Django planning API** | Validates input, calls the providers, places checkpoints, estimates arrival times, classifies risk, ranks routes and builds the heatmap |
| **TomTom** | Geocoding and truck-aware routes with alternatives ([ADR-0004](../adr/0004-routing-and-geocoding-providers.md)) |
| **OSRM demo server and Nominatim** | Keyless car routing and geocoding for local development, used only without a TomTom key |
| **Open-Meteo** | Hourly wind, rain, snow and temperature forecasts, no key ([ADR-0005](../adr/0005-weather-forecast-provider.md)) |
| **Cache** | Avoids repeat provider calls for the same place, route or forecast |
| **Tile server** | Basemap tiles. openstreetmap.org for development, a keyed provider in production |

## 4. Main flow

```mermaid
sequenceDiagram
  participant U as Driver
  participant F as Frontend
  participant A as Django API
  participant R as Routing and geocoding
  participant W as Open-Meteo
  U->>F: origin, destination, departure, load, interval
  F->>A: POST /api/routes/plan/
  A->>R: geocode origin and destination
  A->>R: truck routes with alternatives (plus via-point requests if fewer than 3)
  A->>A: place checkpoints every 10, 25 or 50 miles and estimate each ETA
  A->>W: hourly forecasts for checkpoints and corridor cells (batched, in parallel)
  A->>A: weather at each ETA, classify risk, summarise, rank, build the heatmap
  A-->>F: routes, checkpoints, summaries, recommendation, 49 heatmap frames
  F->>U: map and route cards; the slider moves the truck and swaps heatmap frames locally
```

The whole plan, including all 49 heatmap frames, comes back in **one response**. Moving the
slider never calls the server.

## 5. Key decisions

| Decision | Choice | ADR |
|----------|--------|-----|
| Frontend framework | Next.js (React), App Router | [0001](../adr/0001-nextjs-frontend.md) |
| Map | Leaflet with one canvas renderer and configurable tiles | [0002](../adr/0002-leaflet-map-and-tiles.md) |
| Backend shape | Stateless Django REST framework API, provider calls in a small thread pool | [0003](../adr/0003-stateless-django-api.md) |
| Routing and geocoding | TomTom (truck), with a keyless OSRM and Nominatim fallback for development | [0004](../adr/0004-routing-and-geocoding-providers.md) |
| Weather | Open-Meteo hourly forecasts within a per-plan location budget | [0005](../adr/0005-weather-forecast-provider.md) |
| Risk classification | The brief's thresholds; shared boundaries go to the higher level | [0006](../adr/0006-risk-classification.md) |
| Ranking | No Travel, Severe and High miles, then average risk, then travel time | [0007](../adr/0007-route-ranking.md) |
| Heatmap | Risk-level grid for 49 hours, drawn as one canvas image | [0008](../adr/0008-corridor-heatmap.md) |
| Working before the backend | Temporary in-browser demo data, removed when the API was connected (deprecated) | [0009](../adr/0009-frontend-demo-data.md) |
| Accessibility and layout | ARIA patterns, a text alternative for the map, optional shortcuts, one responsive layout | [0010](../adr/0010-accessibility-and-responsive-layout.md) |
| Playback and time zone | One trip clock moves the truck and the heatmap; times are in the origin's zone | [0011](../adr/0011-trip-playback-and-trip-time-zone.md) |
| Place suggestions | Through the API, from TomTom, or Open-Meteo without a key | [0012](../adr/0012-place-suggestions.md) |
| Page layout | One scrolling page on small screens, three columns on large ones | [0013](../adr/0013-one-page-on-small-screens.md) |

## 6. Quality attributes

| Attribute | Approach |
|-----------|----------|
| **Correctness** | Risk rules and ranking are pure functions with table-driven tests at every threshold. Browser tests drive the built app against the real API, with a deterministic provider stub. |
| **Latency** | Geocoding and weather requests run in parallel, weather is batched (up to 100 locations per request), and provider responses are cached. |
| **UI performance** | One canvas renders all vectors. Route layers are memoised, so playback only moves the truck and, once an hour, redraws the heatmap canvas. 400 frames of playback in the development build ran without a dropped frame (at most 16.8 ms between frames). |
| **Smooth navigation** | Animated "fly to" moves (instant under reduced motion), 0.25 zoom steps, fitting that keeps routes clear of the overlays, and a map that resizes with the layout. |
| **Resilience** | Provider timeouts and one retry. Readable 422, 502 and 503 errors. The last good plan stays on screen while a new one loads, and a failure clears it. "Try again" repeats the request when a retry can help: after a network failure, a timeout or a busy or failing service. |
| **Security** | Provider keys exist only on the server. CORS allows only the frontend's origin. Input is validated, and requests are throttled per IP address. |
| **Accessibility** | Keyboard operation, screen reader support, optional single-key shortcuts and a phone layout ([ADR-0010](../adr/0010-accessibility-and-responsive-layout.md)). |
| **Explainability** | Each checkpoint carries `risk_reasons`, and each plan carries a `recommendation_reason`. |

## 7. Deployment

```mermaid
flowchart LR
  Browser --> Vercel[Vercel: Next.js]
  Browser --> Host[Render or Fly.io: Django under gunicorn]
  Host --> TomTom[TomTom]
  Host --> OM[Open-Meteo]
  Host -.-> Redis[(Redis, optional)]
```

- **Frontend:** Vercel, with `NEXT_PUBLIC_API_URL` pointing at the API and a keyed tile
  provider in `NEXT_PUBLIC_MAP_TILE_URL`.
- **Backend:** one container running gunicorn with threads, configured with `TOMTOM_API_KEY`,
  `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS` and `CORS_ALLOWED_ORIGINS`. Set `REDIS_URL` when
  running more than one instance.
- **Database:** none for planning. Django's default SQLite covers the framework's own needs.

## 8. Risks and open questions

| Risk | Mitigation |
|------|------------|
| Free-tier quotas: TomTom 2,500 requests a day, Open-Meteo about 25 to 40 uncached plans a day | Caching, a per-plan location budget and per-IP throttling. Paid plans for production. See [third-party services](third-party-services.md). |
| The free Open-Meteo API is for non-commercial use only | Acceptable for the assessment. Production uses the commercial plan or another `WeatherProvider`. |
| The development fallback returns car routes and has no availability guarantee | Used only without a TomTom key, and labelled in the UI. |
| Forecast accuracy falls with lead time | Departures are limited to seven days ahead, and each checkpoint shows the time its forecast applies to. |
| The brief leaves edge cases open | Interpretations are recorded in [ADR-0006](../adr/0006-risk-classification.md) and [ADR-0007](../adr/0007-route-ranking.md). |

# High-Level Design: Weather-Aware Truck Routing

Status: **frontend implemented; backend proposed** (see the [ADRs](../adr/README.md)).

## 1. Problem

A truck driver enters an origin, a destination, a departure time and a load weight. The
system returns **three route options**, samples the weather on each route at the time the truck
is **expected to be there**, rates the risk with the assessment's wind/rain/snow and load rules,
recommends the safest route (balancing risk and drive time), and shows everything on a map with
a **0–48 h weather heatmap** of the trip corridor.

Evaluation weights in the brief:

| Weight | Area                                         | Where it lives                  |
|--------|----------------------------------------------|---------------------------------|
| 40 %   | Routes, weather, risk and recommendation     | Backend domain layer            |
| 40 %   | UI, map and heatmap smoothness/performance   | Frontend map and heatmap layers |
| 15 %   | Code quality                                 | Both                            |
| 5 %    | Documentation and walkthrough                | `docs/`, Loom                   |

## 2. Goals and non-goals

**Goals**
- Correct, explainable risk: every checkpoint lists the rules that fired.
- Deterministic recommendation following the brief's order of preference.
- A map that stays smooth while the forecast slider moves.
- Clear loading, error and empty states. Clear errors when an upstream provider fails.

**Non-goals**
- Building a routing engine or a weather model (third-party APIs are allowed).
- User accounts, saved trips, or live re-routing while driving.
- Mobile apps. The web UI is responsive but desktop-first.

## 3. System context

```mermaid
flowchart LR
  Driver((Driver)) -->|browser| FE[Next.js frontend]
  FE -->|POST /api/routes/plan/| BE[Django planning API]
  BE -->|geocode + 3 HGV routes| ORS[OpenRouteService]
  BE -->|hourly forecast, many points per call| OM[Open-Meteo]
  BE <-->|forecast + route cache| Cache[(Redis / Django cache)]
  FE -->|map tiles| OSM[OpenStreetMap tiles]
```

| Component              | Responsibility                                                                 |
|------------------------|---------------------------------------------------------------------------------|
| **Next.js frontend**   | Trip form, route list, Leaflet map, risk-coloured routes, checkpoints, heatmap |
| **Django planning API**| Validate input, orchestrate providers, sample checkpoints, score risk, rank    |
| **OpenRouteService**   | Geocoding and `driving-hgv` directions with alternatives ([ADR-0003](../adr/0003-routing-and-geocoding-provider.md)) |
| **Open-Meteo**         | Hourly wind, rain and snowfall forecast up to 16 days, no key ([ADR-0004](../adr/0004-weather-provider.md)) |
| **Cache**              | Avoids repeat provider calls for the same rounded location and hour          |

## 4. Main flow

```mermaid
sequenceDiagram
  participant U as Driver
  participant F as Frontend
  participant A as Django API
  participant R as OpenRouteService
  participant W as Open-Meteo
  U->>F: origin, destination, departure, load, interval
  F->>A: POST /api/routes/plan/
  A->>R: geocode origin + destination (parallel)
  A->>R: directions driving-hgv, 3 alternatives
  A->>A: sample checkpoints every 10/25/50 mi, compute ETA at each
  A->>W: hourly forecast for all checkpoints + corridor grid (batched, parallel)
  A->>A: pick forecast hour at each ETA → classify risk → summarise → rank
  A-->>F: routes, checkpoints, summaries, recommendation, heatmap frames
  F->>U: map + route cards; slider swaps heatmap frames locally
```

The whole plan, including all 49 heatmap frames, comes back in **one response**. Moving the
slider never calls the server.

## 5. Key design decisions

| Decision | Choice | ADR |
|----------|--------|-----|
| Frontend framework and map | Next.js (React) + Leaflet canvas renderer + `leaflet.heat` | [0001](../adr/0001-frontend-nextjs-and-leaflet.md) |
| Backend shape | Stateless Django + DRF API, async provider calls, no database writes | [0002](../adr/0002-stateless-django-planning-api.md) |
| Routing and geocoding | OpenRouteService `driving-hgv` | [0003](../adr/0003-routing-and-geocoding-provider.md) |
| Weather | Open-Meteo hourly forecast | [0004](../adr/0004-weather-provider.md) |
| Risk and recommendation | Pure-Python rules engine; interpretation of brief edge cases | [0005](../adr/0005-risk-and-recommendation-rules.md) |
| Heatmap | Server-computed corridor grid, 49 hourly frames, client frame swap | [0006](../adr/0006-corridor-heatmap.md) |
| Working before the backend | In-browser demo data source behind the same contract | [0007](../adr/0007-frontend-demo-data-source.md) |

## 6. Quality attributes

| Attribute | Approach |
|-----------|----------|
| **Correctness** | Risk rules and ranking are pure functions with table-driven unit tests at every threshold boundary. |
| **Latency** | Geocoding runs in parallel; weather is batched (many coordinates per Open-Meteo call) and fetched concurrently; forecasts are cached by rounded location and hour. Target: under 3 s p50 for a 1,000-mile trip when the cache is cold (to be measured). |
| **UI performance** | Canvas renderer for vectors. The route layers are memoised so a slider tick touches only the heat layer (`setLatLngs`). Heat frames are precomputed once per plan. |
| **Resilience** | Provider timeouts (10 s) and one retry on 5xx or 429. If a provider fails, the API returns 502 with a readable `detail`. If ORS returns fewer than 3 routes, waypoint-forced alternatives fill the gap ([ADR-0003](../adr/0003-routing-and-geocoding-provider.md)). |
| **Security** | Provider API keys exist only on the server (env vars). CORS is restricted to the frontend origin. Input is validated by serializers. Requests are throttled per IP. |
| **Explainability** | Each checkpoint carries `risk_reasons`, and the response carries `recommendation_reason`. |

## 7. Deployment (proposed)

```mermaid
flowchart LR
  Browser --> Vercel[Vercel: Next.js static/edge]
  Browser --> Render[Render / Fly.io: Django on uvicorn]
  Render --> Redis[(Managed Redis)]
  Render --> ORS & OM[Open-Meteo]
```

- Frontend: Vercel, with `NEXT_PUBLIC_API_URL` set to the API.
- Backend: one container running `uvicorn config.asgi:application`, with `ORS_API_KEY`, `ALLOWED_HOSTS` and `CORS_ALLOWED_ORIGINS` in its environment.
- No database is needed for planning. Django's default SQLite is enough for the framework itself.

## 8. Risks and open questions

| Risk | Mitigation |
|------|------------|
| ORS free tier limits (directions per day and per minute). Alternative routes may be capped on long trips. | Cache routes by request. Spike to check ORS limits before backend work starts. Waypoint-forced alternatives as a fallback. |
| The Open-Meteo free API is for non-commercial use. | Acceptable for the assessment. Swap the provider behind the `WeatherProvider` interface for production. |
| Forecasts only reach 16 days ahead. Hourly precision falls off with lead time. | Reject departures past the horizon with a clear message. Show the forecast hour each checkpoint uses. |
| The brief leaves edges open (bucket boundaries, how miles are attributed, where No Travel ranks). | Documented interpretations in [ADR-0005](../adr/0005-risk-and-recommendation-rules.md). |

# Backend: Django planning API

A stateless Django REST framework API. For an origin, a destination, a departure time, a load
weight and a sampling interval, it returns up to three truck routes rated for weather risk, a
recommendation with its reason, and a 49-hour risk heatmap of the trip corridor. The design is
in the [low-level design](../docs/design/low-level-design.md), and the external services are
described in [third-party services](../docs/design/third-party-services.md).

## Run it

```bash
uv sync
cp .env.example .env
uv run python manage.py runserver 8000
```

There is no database, so there are no migrations to run.

- `POST /api/routes/plan/` plans a trip. The request and response are documented in the
  [low-level design](../docs/design/low-level-design.md#1-api-contract).
- `GET /api/health/` returns `{"status": "ok"}`.

## Check it

```bash
uv run pytest
uv run ruff check .
uv run ruff format --check .
```

The tests make no network calls: provider adapters are tested with `httpx.MockTransport`, and
the planner and API with in-memory providers.

## Data sources

| Data | With `TOMTOM_API_KEY` | Without it (development fallback) |
|------|-----------------------|-----------------------------------|
| Routes and travel times | TomTom Routing API, truck mode, with the gross weight | OSRM public demo server: car routes |
| Geocoding | TomTom Search API | Nominatim (OpenStreetMap) |
| Weather | Open-Meteo | Open-Meteo |

The development fallback needs no keys, but it is for light development use only:

- **Nominatim:** read the [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/)
  before using it. It allows at most one request per second per application, requires a
  User-Agent that identifies the application, expects results to be cached, forbids bulk
  geocoding and autocomplete (so place suggestions come from Open-Meteo instead), and requires
  OpenStreetMap attribution. The API spaces Nominatim requests one second apart within a process, caches every result for seven days, sends `HTTP_USER_AGENT`,
  and lists OpenStreetMap as a data source in every plan. Run a single process while using
  the fallback, because the spacing is per process.
- **OSRM demo server:** see its [usage policy](https://github.com/Project-OSRM/osrm-backend/wiki/API%20Usage%20Policy).
  It has no availability guarantee and returns car routes, which ignore truck and weight
  restrictions. Requests are spaced one second apart and routes are cached for 30 minutes.
  Plans say when it is in use.
- **Open-Meteo:** the free API is for non-commercial use, up to 10,000 calls a day, 5,000 an
  hour and 600 a minute, where each location counts as a call. Its data is licensed CC BY 4.0,
  and every plan credits it. Production use needs Open-Meteo's commercial plan.

## Configuration

Settings come from environment variables. A local `.env` file is read at start-up, and
variables already set in the environment take precedence. See `.env.example` for all of them.

| Variable | Default | Purpose |
|----------|---------|---------|
| `DJANGO_SECRET_KEY` | development key | Required in production |
| `DJANGO_DEBUG` | `false` | Debug mode. Also allows any localhost origin for CORS. |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | Host names the API answers to |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` | Frontend origins allowed to call the API |
| `TOMTOM_API_KEY` | empty | TomTom key. Empty selects the development fallback. |
| `TRUCK_TARE_WEIGHT_LB` | `35000` | Empty truck weight added to the load for routing |
| `HTTP_USER_AGENT` | `weather-aware-truck-routing/0.1` | Identifies the app to providers |
| `REDIS_URL` | empty | Shared cache. Empty uses process memory. |
| `PLAN_THROTTLE_RATE` | `20/min` | Plans allowed per client address |
| `SUGGEST_THROTTLE_RATE` | `30/min` | Place suggestion and position requests allowed per client address |
| `PLACE_LOOKUP_DAILY_LIMIT` | `800` | Suggestions and position lookups sent to TomTom per UTC day, for all visitors. Counted per process without `REDIS_URL`. |
| `TRUSTED_PROXY_COUNT` | `0` | Proxies in front of the app, for client addresses |
| `SENTRY_DSN` | empty | Where error reports go ([ADR-0014](../docs/adr/0014-visits-and-error-reports.md)). Empty sends none. |
| `TOMTOM_BASE_URL`, `OSRM_BASE_URL`, `NOMINATIM_BASE_URL`, `OPEN_METEO_BASE_URL`, `OPEN_METEO_GEOCODING_BASE_URL` | the public services | Provider base URLs; the end-to-end tests point them at a local stub |

## Deploy

Run the WSGI app with gunicorn and threads. Each plan waits on network calls, so threads keep
one process busy:

```bash
uv run gunicorn config.wsgi --workers 2 --threads 8 --timeout 60
```

Set `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `TOMTOM_API_KEY` and
`TRUSTED_PROXY_COUNT`, and `SENTRY_DSN` for error reports. Set `REDIS_URL` when running more than one instance, so the cache is
shared.

## Layout

```
config/            settings, URLs, WSGI and ASGI entry points
planning/
  domain/          risk rules, checkpoints, summaries, ranking, alternatives, heatmap (pure Python)
  providers/       TomTom, OSRM, Nominatim and Open-Meteo adapters, caching, shared HTTP client
  services/        the planner, which ties the providers and the domain together
  api/             request validation, the response format, views and error responses
  tests/           unit, adapter, planner and API tests
```

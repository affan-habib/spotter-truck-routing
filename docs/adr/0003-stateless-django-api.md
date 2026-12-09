# ADR-0003: A stateless Django REST API

- Status: Accepted
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

The brief requires Django. One plan needs two geocoding calls, one to three routing calls and
several batched weather calls. Nothing in the brief needs accounts or saved trips. How should
the API be shaped, and how should it run the provider calls?

## Decision drivers

- Django is required. The app needs one endpoint.
- Validation, readable errors and throttling with little custom code.
- Provider calls should overlap to keep latency down.
- Simple deployment and testing.

## Considered options

1. Django REST framework (DRF) with a synchronous view and a small thread pool for provider calls
2. DRF with async views (the `adrf` package) and `httpx.AsyncClient` under ASGI
3. Plain Django views with hand-written validation
4. A background job queue (Celery) with polling

## Decision outcome

Chosen option: "DRF with a synchronous view and a small thread pool", because DRF provides
serializers, consistent error responses and per-IP throttling, while a bounded thread pool
gives enough concurrency for a handful of I/O-bound calls. DRF itself has no async views.

- One endpoint: `POST /api/routes/plan/`, plus `GET /api/health/`.
- No models. Each plan is computed per request. The Django cache stores provider responses:
  local memory by default, Redis when `REDIS_URL` is set.
- Provider calls go through one shared, thread-safe `httpx.Client` with timeouts and one retry.
  Each plan uses a `ThreadPoolExecutor` with at most four workers.
- The Django app is called `planning`, not `routing`, to avoid confusion with Django's URL
  routing. It is split into `domain/` (pure Python), `providers/` (HTTP adapters behind
  Protocols), `services/` (orchestration) and `api/` (serializers and views).
- Production runs under gunicorn with threads.

### Consequences

- Good, because a stateless API scales horizontally and needs no application migrations.
- Good, because the domain layer imports neither Django nor HTTP code, so it is unit-tested in
  isolation, and the planner is tested with fake providers.
- Bad, because a slow provider holds a worker thread for the whole request. Gunicorn threads and
  provider timeouts bound this.
- Bad, because the local-memory cache is per process. Multi-instance deployments should set
  `REDIS_URL`.

### Confirmation

API tests cover the 400, 422, 429 and 502/503 responses. Code review checks that
`planning/domain` has no Django or `httpx` imports.

## Pros and cons of the options

### DRF with async views

- Good, because it gives concurrency without threads.
- Bad, because it needs an extra dependency, and the sync/async boundary complicates the cache
  and tests.

### Plain Django views

- Good, because it needs one dependency fewer.
- Bad, because validation, error format and throttling must be written by hand.

### Background job with polling

- Good, because it suits jobs that take minutes.
- Bad, because it adds a broker and a polling UI for a request that finishes in seconds.

## More information

- Providers: [ADR-0004](0004-routing-and-geocoding-providers.md) and
  [ADR-0005](0005-weather-forecast-provider.md).
- Revisit if plans regularly take longer than about 10 seconds; moving the planner to a
  background job would then be a contained change in `planning/services/`.

# ADR-0002: Stateless Django planning API

- Status: Proposed
- Date: 2026-12-10

## Context
The brief requires Django. A plan is computed from the request and live provider data. Nothing in the brief needs accounts or saved trips. One plan fans out to many slow HTTP calls (geocoding, routing, many weather batches).

## Options
| Option | Notes |
|--------|-------|
| **Django + DRF, async view, `httpx.AsyncClient`, served by uvicorn (ASGI)** | Concurrent provider calls without threads. DRF gives validation, error format and throttling. |
| Django + DRF, sync view + `ThreadPoolExecutor` | Works under gunicorn. Thread-pool sizing ties up workers during slow upstream calls. |
| Plain Django views (no DRF) | One dependency fewer, but validation and throttling have to be hand-written. |
| Celery job + polling | Only worth it for plans that take tens of seconds. Adds a broker and polling UX. |

## Decision
A stateless DRF API with one endpoint, `POST /api/routes/plan/`, implemented as an async view that calls providers concurrently through a shared `httpx.AsyncClient`. It runs under uvicorn. The planning logic lives in a framework-free `domain/` package, and providers sit behind Protocols, so tests can use fakes.

No models or database writes. The Django cache (Redis in production, local memory in development) stores provider responses.

## Consequences
- Simple to deploy and scale horizontally. No migrations to manage beyond Django's own.
- All latency is provider-bound, so caching and batching matter more than server CPU.
- If plans become slow (more than 10 s), moving to a background job is a contained change in `services/planner.py`.

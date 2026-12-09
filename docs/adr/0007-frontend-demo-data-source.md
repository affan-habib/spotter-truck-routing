# ADR-0007: Frontend demo data source until the API exists

- Status: Accepted (temporary)
- Date: 2026-12-10

## Context
The frontend was built before the backend, and the UI makes up 40 % of the score. It needs realistic data to develop and review against, without the frontend becoming dependent on it.

## Decision
`planRoutes()` uses the real API when `NEXT_PUBLIC_API_URL` is set. Otherwise it dynamically imports `api/demo.ts`, a seeded generator that:
- "geocodes" a fixed list of 18 US cities,
- draws three curved routes between them,
- derives weather from moving synthetic storm cells, and
- applies the ADR-0005 rules to produce the same response shape as the API.

The UI shows a "Demo data" banner whenever it is active.

## Consequences
- The frontend is fully reviewable now, with deterministic output for tests.
- The demo code is code-split and is never loaded when the API URL is set.
- Remove it, or keep it only for tests, once the backend is deployed. It must never be used for real plans.

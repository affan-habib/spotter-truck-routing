# ADR-0009: Demo data in the frontend until the API exists

- Status: Deprecated. The demo generator was removed on 2026-12-10, when the frontend was
  connected to the API; the app now always plans through the API.
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

The frontend was built before the backend. Reviewing the UI needs realistic data, but the
frontend must not come to depend on fake data. How does the UI work before the API exists?

## Decision drivers

- The UI can be developed and reviewed before the backend is ready.
- The demo data uses exactly the API's response shape.
- Demo data must never be mistaken for real data.

## Considered options

1. A seeded, in-browser generator used only when no API URL is configured
2. Static JSON fixtures
3. Wait for the backend

## Decision outcome

Chosen option: "a seeded in-browser generator", because it produces varied, deterministic plans
in the real response shape.

- `planRoutes()` calls the API when `NEXT_PUBLIC_API_URL` is set. Otherwise it loads the demo
  generator on demand.
- The generator "geocodes" 18 fixed US cities, draws three curved routes and derives weather
  from moving synthetic storms, then applies the rules of ADR-0006 and ADR-0007.
- A "Demo data" banner is shown whenever it is active.
- **Removal:** the generator and its city list are deleted once the frontend is connected to
  the API. Real plans must never use them.

### Consequences

- Good, because the frontend could be built and reviewed first.
- Bad, because the generator duplicates the backend rules until it is removed.

### Confirmation

When removed, a search for `demo` in `frontend/src` finds no data source, and the app shows no
"Demo data" banner.

## Pros and cons of the options

### Static JSON fixtures

- Good, because they are simple.
- Bad, because one fixture cannot react to the form inputs.

### Waiting for the backend

- Good, because there is no throwaway code.
- Bad, because UI work, which is 40 % of the grade, would start late.

# Frontend: Next.js (React)

```bash
npm install
npm run dev          # http://localhost:3000
```

The app plans every trip through the Django API, so start the [backend](../backend/README.md)
first. The development server calls `http://localhost:8000/api`. Production builds need
`NEXT_PUBLIC_API_URL` (see `.env.example`); it is fixed at build time, so set it before
`npm run build`.

| Script              | Purpose                              |
|---------------------|--------------------------------------|
| `npm run dev`       | Development server                   |
| `npm run build`     | Production build                     |
| `npm run typecheck` | Generate route types and run `tsc`   |
| `npm run lint`      | ESLint                               |
| `npm test`          | Vitest unit tests                    |
| `npm run test:e2e`  | Playwright end-to-end tests          |

Code lives in `src/features/route-planner/` (`api/`, `components/`, `hooks/`, `lib/`).

## Visits and errors

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_POSTHOG_KEY` | PostHog project key (`phc_…`), for visits and planned trips |
| `NEXT_PUBLIC_POSTHOG_HOST` | `https://us.i.posthog.com` (the default) or `https://eu.i.posthog.com` |
| `NEXT_PUBLIC_SENTRY_DSN` | Sentry DSN, for errors in the browser |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Optional, at build time: upload source maps, so Sentry shows the original code |

All are empty by default, which sends nothing, and all are read by `npm run build`, so a change
needs a new build. Neither service is told where a trip starts or ends
([ADR-0014](../docs/adr/0014-visits-and-error-reports.md)).

## End-to-end tests

```bash
npx playwright install chromium   # once
npm run test:e2e
```

`playwright.config.ts` builds the app into `.next-e2e` and starts it with the Django API (through
`uv`, from `../backend`) and a provider stub, `e2e/support/provider-stub.mjs`. The stub stands
in for TomTom, Open-Meteo and the map tiles, so the tests are deterministic and the app under
test calls no external services. (The build still downloads the Inter web font from Google.)
Failures keep a trace: open it with `npx playwright show-trace <path>`.

`E2E_LIVE=1 npm run test:e2e` instead runs the one test tagged `@live`, with the API calling
the real providers: TomTom when `TOMTOM_API_KEY` is set, otherwise the OSRM demo server and
Nominatim, whose policies allow light use only.
See `../docs/design/` for the design.

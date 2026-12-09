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

## End-to-end tests

```bash
npx playwright install chromium   # once
npm run test:e2e
```

`playwright.config.ts` builds the app into `.next-e2e` and starts it with the Django API (through
`uv`, from `../backend`) and a provider stub, `e2e/support/provider-stub.mjs`. The stub stands
in for TomTom, Open-Meteo and the map tiles, so the tests are deterministic and the app under
test calls no external services. (The build still downloads the Geist web fonts from Google.)
Failures keep a trace: open it with `npx playwright show-trace <path>`.

`E2E_LIVE=1 npm run test:e2e` instead runs the one test tagged `@live`, with the API calling
the real providers: TomTom when `TOMTOM_API_KEY` is set, otherwise the OSRM demo server and
Nominatim, whose policies allow light use only.
See `../docs/design/` for the design.

# Weather-Aware Truck Routing

A React (Next.js) and Django web app that helps a truck driver choose the safest route, based on
the weather forecast along each route, the load weight and the travel time.

The assessment brief is in [docs/assessment/fs-assessment-spotter.pdf](docs/assessment/fs-assessment-spotter.pdf).

## Repository layout

| Path | Contents |
|------|----------|
| `frontend/` | Next.js (React, TypeScript, Tailwind) app with a Leaflet map |
| `backend/` | Django REST API that plans and rates the routes |
| `docs/` | Design documents, decision records and the brief ([index](docs/README.md)) |

## Run it locally

You need [uv](https://docs.astral.sh/uv/) and Node.js 22. Start the API, then the frontend, in
two terminals:

```bash
cd backend
uv sync
cp .env.example .env
uv run python manage.py runserver 8000
```

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000. Without a `TOMTOM_API_KEY`, the API uses keyless development
services: the OSRM demo server, which gives car routes, and Nominatim. Both ask for light use
only; their usage policies are summarised in the [backend README](backend/README.md#data-sources).

## Checks

| Folder | Commands |
|--------|----------|
| `backend/` | `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .` |
| `frontend/` | `npm run typecheck`, `npm run lint`, `npm test` |
| `frontend/` | `npm run test:e2e`: browser tests of the built app and the API (see below) |

GitHub Actions runs all of them on every pull request and on `main`.

The end-to-end tests need uv and Playwright's Chromium, installed once with
`npx playwright install chromium`. They start their own API, frontend and provider stub on
ports 8110, 3310 and 8190, so the app under test calls no external services; only the build
downloads the Inter web font, as every build does. Details are in the
[frontend README](frontend/README.md#end-to-end-tests).

## Documentation

- [High-level design](docs/design/high-level-design.md)
- [Low-level design](docs/design/low-level-design.md)
- [Third-party services](docs/design/third-party-services.md)
- [Architecture decision records](docs/adr/README.md)

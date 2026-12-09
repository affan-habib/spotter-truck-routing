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

## Documentation

- [High-level design](docs/design/high-level-design.md)
- [Low-level design](docs/design/low-level-design.md)
- [Third-party services](docs/design/third-party-services.md)
- [Architecture decision records](docs/adr/README.md)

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

## Documentation

- [High-level design](docs/design/high-level-design.md)
- [Low-level design](docs/design/low-level-design.md)
- [Third-party services](docs/design/third-party-services.md)
- [Architecture decision records](docs/adr/README.md)

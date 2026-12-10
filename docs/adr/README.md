# Architecture decision records

An architecture decision record (ADR) captures one significant decision: the problem, the
options considered, the choice and its consequences. These ADRs follow
[MADR 4](https://adr.github.io/madr/) (Markdown Architectural Decision Records). Start new ones
from [template.md](template.md).

## Index

| ADR | Decision | Status |
|-----|----------|--------|
| [0001](0001-nextjs-frontend.md) | Next.js (React) for the frontend | Accepted |
| [0002](0002-leaflet-map-and-tiles.md) | Leaflet with a canvas renderer and configurable tiles | Accepted |
| [0003](0003-stateless-django-api.md) | A stateless Django REST API | Accepted |
| [0004](0004-routing-and-geocoding-providers.md) | TomTom for truck routing and geocoding, with a keyless development fallback | Accepted |
| [0005](0005-weather-forecast-provider.md) | Open-Meteo hourly forecasts within a per-plan location budget | Accepted |
| [0006](0006-risk-classification.md) | Risk classification rules | Accepted |
| [0007](0007-route-ranking.md) | Route ranking and the recommendation | Accepted |
| [0008](0008-corridor-heatmap.md) | Corridor heatmap as a risk-level grid on a canvas overlay | Accepted |
| [0009](0009-frontend-demo-data.md) | Demo data in the frontend until the API exists | Deprecated: removed when the API was connected |
| [0010](0010-accessibility-and-responsive-layout.md) | Accessibility, keyboard shortcuts and responsive layout | Accepted |
| [0011](0011-trip-playback-and-trip-time-zone.md) | One trip clock for the truck, the heatmap and the origin's time zone | Proposed |
| [0012](0012-place-suggestions.md) | Place suggestions from TomTom, or Open-Meteo without a key | Proposed |

## Process

- **Statuses:** Proposed, then Accepted or Rejected. Later an ADR can become Deprecated, or
  "Superseded by ADR-NNNN".
- **One decision per file,** named `NNNN-short-title.md` with the next free number.
- **Accepted ADRs are not rewritten.** When a decision changes, add a new ADR that supersedes
  the old one and update both statuses. Fixing typos and links is fine.
- **Every ADR says how it is confirmed** (tests, review checks or measurements), so it stays
  verifiable.

## History

On 2026-12-10, during their first review, the ADRs were restructured into MADR format,
renumbered and accepted by Affan Habib. Old to new numbers: 0001 → 0001 and 0002,
0002 → 0003, 0003 → 0004, 0004 → 0005, 0005 → 0006 and 0007, 0006 → 0008, 0007 → 0009.
ADR-0010 is new.

Later that day the layout described in ADR-0010 was updated in place for the redesign, before
its first release, and ADR-0011 and ADR-0012 were added.

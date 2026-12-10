# Documentation

| Document | What it covers |
|----------|----------------|
| [Assessment brief](assessment/fs-assessment-spotter.pdf) | The original task, rules and grading weights |
| [High-level design](design/high-level-design.md) | Problem, system context, main flow, quality attributes, deployment |
| [Low-level design](design/low-level-design.md) | API contract, frontend and backend structure, algorithms, configuration, tests |
| [Third-party services](design/third-party-services.md) | Which external APIs we use and why, their limits and terms, and how failures surface |
| [Architecture decision records](adr/README.md) | One record per significant decision, in MADR format |

## Folder layout

```
docs/
  README.md                  this index and the glossary
  assessment/                the brief, unchanged
  design/                    high-level design, low-level design, third-party services
  adr/                       decision records, their index and the template
```

## Glossary

| Term | Meaning |
|------|---------|
| Checkpoint | A point on a route, every 10, 25 or 50 miles plus the destination, where the weather is checked |
| Sampling interval | The distance between checkpoints, chosen by the driver |
| ETA | Estimated time of arrival at a checkpoint: departure time plus the elapsed driving time to it |
| Risk level | Low, Moderate, High, Severe or No Travel, from the brief's wind, rain, snow and load rules ([ADR-0006](adr/0006-risk-classification.md)) |
| Risk score | The number for a risk level: Low 0, Moderate 1, High 2, Severe 3, No Travel 4 |
| Average risk | The mile-weighted mean risk score of a route ([ADR-0007](adr/0007-route-ranking.md)) |
| Corridor | The area within 40 miles of any route option |
| Heatmap | Hourly risk levels for a grid of cells covering the corridor, for 0 to 48 hours after departure ([ADR-0008](adr/0008-corridor-heatmap.md)) |
| Place suggestion | A US place name offered while typing an origin or destination ([ADR-0012](adr/0012-place-suggestions.md)) |
| Trip playback | Moving the truck along the selected route, with the heatmap showing the same hour ([ADR-0011](adr/0011-trip-playback-and-trip-time-zone.md)) |
| Trip time zone | The origin's time zone, used for every time shown with a plan ([ADR-0011](adr/0011-trip-playback-and-trip-time-zone.md)) |
| Load weight | The cargo weight entered by the driver, in pounds |
| Gross weight | Load weight plus the empty truck weight. It is sent to the routing provider so weight-restricted roads are avoided. |
| Development fallback | The keyless OSRM and Nominatim services used when no TomTom key is configured ([ADR-0004](adr/0004-routing-and-geocoding-providers.md)) |

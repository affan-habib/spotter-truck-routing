# ADR-0003: OpenRouteService for routing and geocoding

- Status: Proposed
- Date: 2026-12-10

## Context
We need **three route options** for a **truck** and free-text geocoding. Building a routing engine is out of scope.

## Options
| Provider | Truck profile | Alternatives | Geocoding | Cost / key |
|----------|---------------|--------------|-----------|------------|
| **OpenRouteService** | `driving-hgv` (weight, height, hazmat restrictions) | `alternative_routes` with a target count | Pelias, same key | Free key with daily and per-minute quotas |
| OSRM public demo | Car only | Usually 0–2 | None | No key, no SLA, demo use only |
| Mapbox Directions | Car / traffic | Up to 2 alternatives | Yes | Key, free tier |
| HERE / TomTom truck routing | Full truck support | Yes | Yes | Key, trial limits |

## Decision
Use OpenRouteService `driving-hgv` for directions (request 3 alternatives) and ORS geocoding. Pass `load_weight_lb`, converted to tonnes, as the HGV `weight` restriction, so routes respect posted weight limits.

**Fallback when fewer than 3 routes come back:** generate more candidates by routing through a via-point offset perpendicular to the main route's midpoint (±8 % of the straight-line distance). Drop near-duplicates: any candidate that shares more than 80 % of its length with a kept route.

## Consequences
- One key covers both routing and geocoding. The key stays server-side.
- **To verify in a spike before implementation:** ORS limits alternative routes by distance, and the current free-tier quotas need checking. The fallback above covers long trips where ORS returns fewer than 3.
- The provider sits behind the `Router` / `Geocoder` Protocols, so switching to HERE or TomTom later is local to `providers/`.

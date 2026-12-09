# ADR-0006: Server-computed corridor heatmap with client frame swap

- Status: Accepted (frontend) / Proposed (backend)
- Date: 2026-12-10

## Context
The brief asks for a weather heatmap along the trip corridor with a **0–48 hour forecast slider**, and the UI must stay smooth.

## Options
| Option | Pros | Cons |
|--------|------|------|
| **API returns 49 precomputed frames for a corridor grid. The client swaps frames.** | One request. Slider moves are instant and work offline. The client renders cheaply. | Larger payload (about 120 KB before gzip, at 400 points) |
| Client fetches each hour on slider change | Small first response | Network on every tick, which makes it jittery and adds load |
| Weather raster tiles (e.g. an OWM tile layer) | Pretty, nationwide | Not about risk. Different units. A separate key. Not tied to the corridor. |

## Decision
The backend builds a corridor grid (about 25 km spacing, ≤ 400 points, within 60 km of any route). It returns `intensity[hour][point]` in 0..1 for 49 hours, using the same normalisation as the risk scale. The frontend precomputes the 49 point arrays once and calls `heatLayer.setLatLngs(frame)` on each slider change or play tick.

## Consequences
- The slider is purely client-side. Re-renders are limited to the heat canvas.
- The intensity normalisation (`max((wind−15)/40, rain/1.0, snow/3.0)`) is shared and documented in the LLD.
- Grid size is the main lever on payload size and provider calls.

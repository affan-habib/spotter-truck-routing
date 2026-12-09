# ADR-0002: Leaflet with a canvas renderer and configurable tiles

- Status: Accepted
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

The map draws three long routes, up to about 300 checkpoint markers (at a 10-mile interval),
and a heatmap that changes on every slider step. Which map library and tile source should it
use?

## Decision drivers

- Smooth panning, zooming and slider updates at this data volume.
- No API key or billing account needed for development.
- A small bundle and built-in keyboard navigation.
- Tile use that respects the tile provider's policy when the app is hosted.

## Considered options

1. Leaflet with react-leaflet and the canvas renderer
2. MapLibre GL JS (WebGL and vector tiles)
3. Google Maps JavaScript API

## Decision outcome

Chosen option: "Leaflet with react-leaflet and the canvas renderer", because one canvas easily
handles this many vectors, it needs no key, it supports keyboard panning and zooming, and it is
about 40 KB gzipped.

- All routes and markers share one `L.canvas` renderer with extra padding (fewer redraws while
  panning) and a wider hit tolerance (easier tapping on thin lines).
- The tile URL and attribution come from `NEXT_PUBLIC_MAP_TILE_URL` and
  `NEXT_PUBLIC_MAP_TILE_ATTRIBUTION`. The default is openstreetmap.org, for development only.

### Consequences

- Good, because a single canvas, 0.25 zoom steps and animated "fly to" moves keep navigation
  smooth.
- Good, because production can switch to a keyed tile provider through environment variables,
  without code changes.
- Bad, because openstreetmap.org tiles are not for production traffic, so the hosted app must
  configure another provider (for example MapTiler, Stadia Maps or Thunderforest).
- Bad, because raster tiles look soft between zoom levels compared with vector tiles.

### Confirmation

Code review checks that route and checkpoint layers use the shared canvas renderer and that
the tile URL is read only from the environment.

## Pros and cons of the options

### Leaflet with the canvas renderer

- Good, because it is small, mature and keyless.
- Bad, because rendering happens on the CPU. That is fine at this data volume but would not
  scale to nationwide layers.

### MapLibre GL JS

- Good, because GPU rendering and vector tiles scale to much larger data.
- Bad, because it is several times larger and needs a vector tile provider, more than this data
  needs.

### Google Maps JavaScript API

- Good, because users know it.
- Bad, because it needs a key and a billing account.

## More information

- Heatmap rendering: [ADR-0008](0008-corridor-heatmap.md).
- Tile policy: [OSMF tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

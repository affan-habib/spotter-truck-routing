# ADR-0001: Next.js (React) frontend with Leaflet

- Status: Accepted
- Date: 2026-12-10

## Context
The brief asks for React. 40 % of the score is UI, map and heatmap smoothness. The map draws three long polylines, up to about 300 checkpoint markers (at a 10-mile interval), and a heatmap that redraws on every slider tick.

## Options
| Option | Pros | Cons |
|--------|------|------|
| **Next.js + Leaflet + leaflet.heat** | React, file routing, easy deploy to Vercel. Leaflet is small (about 40 KB gzip), needs no API key, and has a canvas renderer. leaflet.heat redraws from a point array. | Leaflet reads `window` on import, so it has to load client-only. |
| Vite SPA + Leaflet | Simplest build | Not requested. Loses Next's deploy and prerender for the page shell. |
| MapLibre GL / deck.gl | GPU rendering, vector tiles | Heavier bundle. Vector tiles need a provider. More than this data volume needs. |
| Google Maps | Familiar | API key, billing, and its own heatmap API |

## Decision
Use Next.js (App Router, TypeScript, Tailwind), with Leaflet loaded through `next/dynamic({ ssr: false })` and `preferCanvas`. The heatmap uses `leaflet.heat` in its own pane below the routes.

## Consequences
- The map is client-only. The page shell and sidebar still prerender.
- A slider tick only calls `setLatLngs` on the heat layer. Route layers are memoised.
- If data volume grows a lot (for example a nationwide heatmap), revisit MapLibre/deck.gl.

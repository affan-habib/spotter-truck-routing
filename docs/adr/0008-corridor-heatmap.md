# ADR-0008: Corridor heatmap as a risk-level grid on a canvas overlay

- Status: Accepted
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

The brief asks for a weather heatmap along the trip corridor with a 0–48 hour forecast slider,
and 40 % of the grade is UI smoothness. What should the API return, and how should the browser
draw it?

## Decision drivers

- The colours must honestly show risk levels, matching the legend and the checkpoints.
- One request per plan. Moving the slider must not touch the network.
- Each slider step must redraw well within one frame (16 ms).
- A bounded payload and a bounded number of weather lookups.

## Considered options

1. The API returns a risk-level grid for 49 hours; the browser draws each hour as one image
2. The API returns weighted points; the browser draws a density heatmap with `leaflet.heat`
3. A third-party weather tile layer
4. The browser fetches each hour when the slider moves

## Decision outcome

Chosen option: "a risk-level grid drawn as one image per hour".

- **Grid:** the bounding box of all routes, padded by 0.5°, divided into square cells in Web
  Mercator (rows evenly spaced in Mercator y, so cells line up with map pixels). The long side
  has at most 48 cells. Cells whose centre is more than 40 miles from every route are outside
  the corridor and stay empty (`null`). If more than 200 cells fall inside the corridor, the
  cells grow until at most 200 remain.
- **Values:** `levels[hour][row * cols + col]` is a risk level from 0 (Low) to 4 (No Travel),
  or `null`. Each cell is classified with the same rules as a checkpoint, including the load
  rules. Hour 0 is the departure hour.
- **Browser:** one `<canvas>` with one pixel per cell is stretched over the grid bounds as a
  Leaflet image overlay, with smoothing. A slider step only calls `putImageData` on that canvas.
  The overlay has its own pane below the routes and ignores pointer events.

### Consequences

- Good, because colours mean exactly what the legend says. In a density heatmap, overlapping
  points add up, so many Low readings can look like High risk.
- Good, because a slider step took 7.6 ms on average (95th percentile 12.7 ms) in the
  development build, including React re-rendering and the canvas redraw.
- Good, because the payload is small: 49 frames of at most a few thousand small integers.
- Bad, because cells are tens of miles wide, so the heatmap shows the corridor's pattern, not
  local detail. Checkpoints carry the precise readings.
- Bad, because smoothing blends colours across cell edges.

### Confirmation

Backend tests check the grid's shape, its bounds and the empty cells outside the corridor.
Frontend tests check the pixel colours for each level. Slider timing is measured in the browser
with the Performance API.

## Pros and cons of the options

### Density heatmap with `leaflet.heat`

- Good, because it is simple to add.
- Bad, because overlapping points brighten, which misrepresents risk, and it redraws every point
  on each frame. It was implemented first and then replaced.

### Third-party weather tiles

- Good, because they show nationwide weather imagery.
- Bad, because they show raw weather, not risk levels, use different units, need a key and are
  not tied to the corridor.

### Fetching each hour on demand

- Good, because the first response is smaller.
- Bad, because every slider step waits for the network, which makes the slider stutter.

## More information

- Wire format: `Heatmap` in `frontend/src/features/route-planner/api/types.ts` and the
  [low-level design](../design/low-level-design.md).

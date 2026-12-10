# ADR-0011: Trip playback and the trip's time zone

- Status: Proposed
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

The brief asks for a weather heatmap with a 0–48 hour forecast slider. The first version changed
only the heatmap colours, so it did not show what the driver needs to know: where the truck will
be at that hour and what the weather is like there. Times were shown in the viewer's time zone,
which is wrong for a dispatcher planning a trip that starts somewhere else. What should the
slider control, and in which time zone are times shown?

## Decision drivers

- 40 % of the grade is UI, map and heatmap smoothness.
- The slider must still cover 0 to 48 hours and drive the heatmap, as the brief asks.
- The map, the heatmap and the text must always describe the same moment.
- Moving the slider must not touch the network ([ADR-0008](0008-corridor-heatmap.md)).
- A time must never be ambiguous about its zone.

## Considered options

1. One trip clock: the slider moves a truck along the selected route, and the heatmap shows that
   hour. Times are in the origin's time zone.
2. Keep the heatmap slider and add a separate control for the truck
3. Option 1, with each time in the local zone of the place it belongs to

## Decision outcome

Chosen option: "option 1", because one clock keeps everything on screen in agreement, and one
time zone lets times be compared and subtracted.

- **The clock** is the number of hours after departure. The slider moves in quarter hours and
  Play advances it every animation frame: one trip hour per second at 1×, or 2× or 4×.
- **The truck's position** is interpolated between the checkpoints' arrival times. The weather
  and risk beside it are those of the nearest checkpoint, at the hour the truck gets there.
  Nothing is calculated that the plan does not contain.
- **The weather at the truck** is a picture that moves while the trip plays, with one sentence,
  instead of separate numbers. The full list of checkpoints is
  folded on every screen size, not only on small ones as in
  [ADR-0010](0010-accessibility-and-responsive-layout.md), because the picture shows the current one.
- **The heatmap frame** is the clock hour that contains the moment shown. Frame 0 is the clock
  hour of departure, so a trip that leaves at 3:45 changes frame at 4:00.
- **Play stops on arrival,** or at 48 hours on a longer trip. The slider still reaches 48 hours
  after arrival, with the truck at the destination.
- **The time zone** is the origin's. The API returns it as `time_zone` (an IANA name), from an
  Open-Meteo lookup that runs beside the forecasts and is cached for 7 days. If the lookup
  fails, the plan is still returned with `null`, and the page uses the viewer's zone and says so.
- **The departure** is one field that shows the current time,
  for leaving now. It opens a picker for a day and a time in
  quarter hours, in the viewer's local time. A note that named that zone was removed as clutter:
  for a trip that starts where the viewer is, which is the usual case, it said nothing new. The
  trip summary shows the departure in the origin's zone.

### Consequences

- Good, because the slider answers "what will it be like when I get there?".
- Good, because playback needs no extra requests, and the truck glides between checkpoints.
- Bad, because arrival times in another zone differ from the clock on the wall there. The page
  names the zone only when it is not the origin's; the line was removed otherwise as clutter.
- Bad, because a viewer outside the origin's zone schedules a departure in one zone and reads the
  plan in another.
- Bad, because a plan for a new origin needs one more weather provider request.

### Confirmation

Unit tests cover the truck's position, the nearest checkpoint, the heatmap frame for departures
within an hour, the next hazard, and times in another zone. Browser tests drive the truck into a
storm, play with reduced motion, and plan from a browser in another time zone. Over 400 frames
of playback in the development build (headless Chromium, 1440×900, stub data), the time between
frames was 16.7 ms on average and at most 16.8 ms, so no frame was dropped.

## Pros and cons of the options

### A separate control for the truck

- Good, because the heatmap can be explored without moving the truck.
- Bad, because the truck and the heatmap can show different hours, which is easy to misread.

### Each time in the local zone of its place

- Good, because an arrival time matches the clock at the destination.
- Bad, because the timeline would jump where the route crosses a zone, and two times could not
  be subtracted.

## More information

- Heatmap frames: [ADR-0008](0008-corridor-heatmap.md). Layout: [ADR-0010](0010-accessibility-and-responsive-layout.md).
- Code: `frontend/src/features/route-planner/lib/playback.ts`, `lib/tripTime.ts` and
  `hooks/useTripPlayback.ts`.
- Revisit if drivers need arrival times in the destination's zone.

# ADR-0013: One scrolling page on small screens, three columns on large ones

- Status: Proposed
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

[ADR-0010](0010-accessibility-and-responsive-layout.md) put the trip and the map behind a
Trip/Map switcher on small screens, and every checkpoint in a table. After planning a trip on a
phone, the new results were hidden behind the other tab. The redesign also added a truck, its
conditions and a playback bar ([ADR-0011](0011-trip-playback-and-trip-time-zone.md)), which belong
next to the map. How should the page be laid out?

This record replaces the "Every checkpoint" and "Small screens" points of ADR-0010. The rest of
that record still applies: the ARIA patterns, the shortcuts, the feedback and reduced motion.

## Decision drivers

- New results are visible without another step, on every screen size.
- The truck's conditions are visible together with the map.
- Everything shown on the map is still available as text.
- One set of components serves every screen size.

## Considered options

1. One scrolling page on small screens, and three columns on large ones
2. Keep the Trip/Map switcher, and open the map after each plan
3. A map that fills the screen, with the trip in a sheet that slides over it

## Decision outcome

Chosen option: "option 1".

- **Small screens:** one page in the order a driver needs it: the trip, the recommendation and
  route picker, the map with playback, the conditions at the truck, then the full route cards.
  After planning, the form folds into a trip summary and the results scroll into view.
- **Wide screens:** three columns show the trip and its routes, the map with the playback bar,
  and the conditions at the truck with the checkpoints. Laptops get the same with narrower sides.
- **Every checkpoint** is listed in driving order next to the conditions at the truck, with its
  arrival time, weather, risk level in words and reasons. The list follows the truck, and
  choosing a checkpoint moves the truck there. The list is folded until it is opened.

### Consequences

- Good, because results are never hidden behind a tab.
- Good, because the map never has to be hidden and shown again.
- Bad, because on small screens the route cards come before the map in focus order but after it
  on screen, since both layouts share one document order.

### Confirmation

Browser tests cover the phone layout, including that results come into view, and the checkpoint
list and the truck staying in step.

## Pros and cons of the options

### Keep the switcher

- Good, because the map can use the whole screen.
- Bad, because the trip and the map can never be seen together.

### A sheet over the map

- Good, because it is familiar from maps apps.
- Bad, because dragging a sheet needs a separate control for keyboards and screen readers, and it
  would be a second layout to maintain.

# ADR-0010: Accessibility, keyboard shortcuts and responsive layout

- Status: Accepted
- Date: 2026-12-10 (layout updated the same day for the redesign)
- Decision makers: Affan Habib

## Context and problem statement

Drivers and dispatchers use the planner on desktops and phones, and reviewers grade smoothness
and clarity. The map is a visual control. How do keyboard users, screen reader users and phone
users get the same information and control?

## Decision drivers

- WCAG 2.2 level AA.
- Everything works with the keyboard alone.
- Everything shown on the map is also available as text.
- Comfortable on a phone.
- Shortcuts must never interfere with typing.

## Considered options

1. Native controls and WAI-ARIA patterns, a text alternative for the map, single-key shortcuts
   that can be turned off, and one responsive layout that becomes a single page on small screens
2. A separate mobile layout
3. Shortcuts with modifier keys only (for example Alt+key)

## Decision outcome

Chosen option: "option 1".

- **Route lists** follow the WAI-ARIA radio group pattern: one Tab stop, arrow keys move the
  selection, Home and End jump to the ends.
- **Every checkpoint** is listed in driving order next to the conditions at the truck, with its
  arrival time, weather, risk level in words and reasons. The list follows the truck, and
  choosing a checkpoint moves the truck there. It is folded on small screens.
- **Place fields** follow the WAI-ARIA combobox pattern ([ADR-0012](0012-place-suggestions.md)).
- **Single-key shortcuts** (`?`, `/`, `1`–`3`, `[`, `]`, `p`, `h`, `f`, `m`) are ignored while
  typing, when Ctrl, Alt or ⌘ is held, and while a dialog is open. They can be turned off in
  the shortcuts dialog (WCAG 2.1.4). The dialog is a native modal `<dialog>`.
- **Feedback:** results and loading are announced through a polite live region. Form errors are
  linked to their fields with `aria-describedby`, and focus moves to the first invalid field.
- **Reduced motion:** map fly animations and smooth scrolling are off when the system asks for
  reduced motion, and playback moves in whole hours instead of gliding.
- **Wide screens:** three columns show the trip and its routes, the map with the playback bar,
  and the conditions at the truck with the checkpoints. Laptops get the same with narrower sides.
- **Small screens:** one scrolling page in the order a driver needs it: the trip, the
  recommendation and route picker, the map with playback, the conditions at the truck, then the
  full route cards. After planning, the form folds into a trip summary and the results scroll
  into view. This replaced a Trip/Map switcher, which left new results hidden behind a tab.
  Inputs use 16 px text so iOS does not zoom, and main controls are at least 40 px tall.
- **Layout containment:** scroll panels are positioned, so visually hidden text stays inside
  them, and scrolling or focusing never shifts the page itself.

### Consequences

- Good, because keyboard and screen reader users can do everything that mouse users can.
- Good, because one codebase serves every screen size.
- Bad, because single-key shortcuts can clash with some assistive technology. The off switch
  mitigates this.
- Bad, because each route card's accessible name is long, since the card is a single radio
  option.
- Bad, because on small screens the route cards come before the map in focus order but after it
  on screen, since both layouts share one document order.

### Confirmation

Unit tests cover the shortcut filter, which ignores typing targets. Browser tests cover the
shortcuts, route selection with the keyboard, and the phone layout, including that results come
into view. A manual keyboard-only pass is part of the frontend verification. An automated
accessibility scan in a browser test is a planned addition.

## Pros and cons of the options

### A separate mobile layout

- Good, because each layout can be tailored.
- Bad, because there are two layouts to maintain, and map state would be duplicated.

### Modifier-key shortcuts only

- Good, because they are rarely triggered by accident.
- Bad, because they are harder to discover and type, and Alt combinations type characters on
  macOS.

## More information

- [WAI-ARIA radio group pattern](https://www.w3.org/WAI/ARIA/apg/patterns/radio/)
- [WCAG 2.1.4 Character Key Shortcuts](https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html)

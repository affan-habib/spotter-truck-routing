# ADR-0001: Next.js (React) for the frontend

- Status: Accepted
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

The brief requires a React frontend and a hosted app. Which React framework should host the
route planner?

## Decision drivers

- React is required. Vite was not requested.
- 40 % of the grade is UI, map and heatmap smoothness, so the page shell should load quickly
  and the map code should load only when it is needed.
- Simple hosting on a free tier.
- TypeScript, linting and testing without extra setup.

## Considered options

1. Next.js (App Router)
2. Vite single-page app
3. React Router in framework mode (formerly Remix)

## Decision outcome

Chosen option: "Next.js (App Router)", because Affan Habib uses it by default for React
work, it prerenders the page shell, and `next/dynamic` keeps Leaflet out of the initial
JavaScript.

### Consequences

- Good, because the header, form and route list are prerendered as static HTML, and the map
  chunk loads separately.
- Good, because Vercel or any Node host can deploy it without configuration.
- Bad, because browser-only libraries such as Leaflet must load with `ssr: false`, and code
  that needs the viewer's clock (the default departure time) must opt out of prerendering with
  `use(browser())`.
- Neutral, because Next.js 16 ships its own documentation in `node_modules/next/dist/docs/`,
  and `frontend/AGENTS.md` requires reading it before changing framework code.

### Confirmation

`npm run build` succeeds and reports `/` as static (○). Code review checks that Leaflet is
imported only from modules loaded through `next/dynamic` with `ssr: false`.

## Pros and cons of the options

### Next.js (App Router)

- Good, because prerendering, code splitting and routing are built in.
- Bad, because the server and client component boundary adds rules to learn.

### Vite single-page app

- Good, because it is the simplest build.
- Bad, because the whole page renders in the browser, and it was not requested.

### React Router in framework mode

- Good, because it offers data loaders and progressive enhancement.
- Bad, because this app has one page and one API call, so loaders add little.

## More information

- Map library and tiles: [ADR-0002](0002-leaflet-map-and-tiles.md).

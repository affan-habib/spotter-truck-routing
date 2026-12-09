# ADR-0004: TomTom for truck routing and geocoding, with a keyless development fallback

- Status: Accepted
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

The planner needs up to three route options for a truck between two free-text places, with
travel times good enough to estimate the arrival time at every checkpoint. Building a routing
engine is out of scope. Which providers should geocode the places and calculate the routes?

## Decision drivers

- Truck-aware routing that respects weight restrictions, since the user drives a truck.
- Alternative routes for long trips, which are most trips here.
- Geocoding from the same provider and key where possible.
- A free tier without a credit card, for development and the assessment.
- A simple, documented response format.
- The project should run locally without any keys.

## Considered options

1. TomTom Routing API (`travelMode=truck`) and TomTom Search API geocoding
2. HERE Routing v8 (truck mode) and HERE Geocoding & Search
3. OpenRouteService `driving-hgv` and ORS geocoding
4. OSRM public demo server and Nominatim (both keyless)
5. Mapbox Directions and geocoding

## Decision outcome

Chosen option: "TomTom" when `TOMTOM_API_KEY` is set, and "OSRM demo server and Nominatim" as
an automatic, clearly labelled fallback for local development when it is not.

- **Routing:** TomTom `calculateRoute` with `travelMode=truck`, `vehicleCommercial=true`,
  `maxAlternatives=2`, `departAt` set to the departure time (traffic-aware), and
  `vehicleWeight` set to an estimated gross weight: load weight plus a configurable empty truck
  weight (`TRUCK_TARE_WEIGHT_LB`, default 35,000 lb). The route's progress points
  (`extendedRouteRepresentation=travelTime`) supply elapsed times along the route, which give
  each checkpoint its ETA.
- **Geocoding:** TomTom Search `geocode`, limited to the United States.
- **Development fallback:** OSRM's public demo server (car profile) and Nominatim. The API
  follows their usage policies: an identifying `User-Agent`, at most one Nominatim request per
  second for the whole process, and cached results. Responses carry a notice so the UI states
  that development data sources are in use.
- **Fewer than three routes:** the planner requests extra candidates through a via point
  offset sideways from the fastest route's midpoint, at ±12 % and then ±25 % of the
  straight-line distance. It keeps a candidate only if its travel time is at most 1.5 times the
  fastest route's and it shares less than 80 % of its length with a route already kept. If
  three distinct routes still cannot be found, the API returns the ones it has, with a notice.

### Consequences

- Good, because one key covers routing and geocoding, truck restrictions are respected, and
  TomTom returns plain latitude and longitude points, so no polyline decoding is needed.
- Good, because the project runs end to end without keys during development.
- Bad, because TomTom's free tier allows 2,500 non-tile requests a day across its APIs. A plan
  uses three to five requests (two geocodes and one to three routing calls), so roughly 500 to
  800 plans a day. Cached geocodes cost nothing.
- Bad, because the fallback returns car routes, and the OSRM demo server has no availability
  guarantee. It is never used when a TomTom key is set.
- Bad, because via-point alternatives can include short detours around the via point.

### Confirmation

Provider adapters are tested against recorded-shape responses with `httpx.MockTransport`, so
tests make no live calls. Planner tests cover the via-point fallback and the "fewer than three
routes" notice.

## Pros and cons of the options

### TomTom

- Good, because it has truck routing with vehicle weight, up to five alternatives, and
  departure-time traffic, all under one key, with no credit card for the free tier.
- Bad, because the free tier is capped per day, and production use needs a paid plan.

### HERE

- Good, because it has full truck support and up to six alternatives.
- Bad, because routes come back as flexible polylines that need decoding, and the free-tier
  terms are unclear (the pricing page and the Limited plan page disagree).

### OpenRouteService

- Good, because it has a free key and an HGV profile.
- Bad, because the public API returns alternative routes only for routes up to 100 km, and most
  trips here are far longer.

### OSRM demo server and Nominatim

- Good, because no key is needed.
- Bad, because OSRM's demo server is car-only and not for production, and Nominatim allows at
  most one request per second for a whole application and no bulk geocoding.

### Mapbox

- Good, because it offers alternatives and traffic-aware durations.
- Bad, because it has no truck profile.

## More information

- Limits, terms and sources: [third-party services](../design/third-party-services.md).
- Revisit if TomTom's quota or terms block the hosted app, or if the brief requires hazmat or
  height restrictions.

# Third-party services

## Do we need third-party APIs?

Yes, for the data we cannot produce ourselves:

- **Weather forecasts.** These are the "predictions". They come from numerical weather models,
  so we use a forecast API and do not build any prediction model or machine learning.
- **Road routing** with realistic travel times and truck restrictions.
- **Geocoding,** which turns "Denver, CO" into coordinates.
- **Map tiles** for the basemap.

Everything derived from that data is our own code and is covered by tests: checkpoint
positions and ETAs, risk levels, route summaries, the recommendation and the corridor heatmap.

## Services

| Service | Used for | Key | Free tier and limits | Terms we must follow | Calls per plan |
|---------|----------|-----|----------------------|----------------------|----------------|
| [TomTom Routing API](https://docs.tomtom.com/routing-api/documentation/routing/calculate-route/) | Truck routes, travel times and alternatives (production) | `TOMTOM_API_KEY`, server-side only | Freemium: 2,500 non-tile requests a day shared across TomTom APIs, no credit card. Over the limit, requests return HTTP 429. | Keep the key on the server. Paid plan for production volume. | 1 to 3 |
| [TomTom Search API](https://docs.tomtom.com/search-api/documentation/geocoding-service/geocode/) (geocode) | Place names to coordinates (production) | Same key | Same shared daily quota | As above | 2, cached for 7 days |
| [TomTom fuzzy search](https://docs.tomtom.com/search-api/documentation/search-service/fuzzy-search) | Place suggestions while typing (production) | Same key | Same shared daily quota | As above | Usually 1 to 3 for each new place typed, cached for 7 days. With reverse geocoding, at most 800 a day (`PLACE_LOOKUP_DAILY_LIMIT`) |
| [TomTom Reverse Geocoding](https://docs.tomtom.com/search-api/search-api-documentation-reverse-geocoding/reverse-geocode) | The name of the driver's position, only when they ask for it (production) | Same key | Same shared daily quota | As above | None; 1 for each "Use my current location" |
| [Open-Meteo Geocoding API](https://open-meteo.com/en/docs/geocoding-api) | Place suggestions, development fallback only | None | Open-Meteo's free limits, below | Non-commercial use only. CC BY 4.0, data from GeoNames. | As above |
| [Open-Meteo Forecast API](https://open-meteo.com/en/docs) | Hourly wind, rain, snow and temperature | None | 10,000 calls a day, 5,000 an hour, 600 a minute, 300,000 a month. Each location counts as at least one call. Up to 1,000 locations per request. | Non-commercial use only on the free API. Data is CC BY 4.0, so the UI credits Open-Meteo. | About 250 to 450 locations in 3 to 5 requests, cached for 30 minutes |
| [OSRM demo server](https://github.com/Project-OSRM/osrm-backend/wiki/API%20Usage%20Policy) | Car routes, development fallback only | None | No availability guarantee. Light, non-commercial use only. | Send an identifying `User-Agent`. Never use it in production. | 1 to 3 |
| [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) | Geocoding, development fallback only | None | At most 1 request per second for the whole application. No bulk geocoding. | Send an identifying `User-Agent`, cache results, and credit OpenStreetMap. Never use it in production. | 2, cached for 7 days |
| [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/) | Basemap, development default | None | For development and low-traffic use only | Show the attribution. Production must set a keyed tile provider through `NEXT_PUBLIC_MAP_TILE_URL`. | One request per visible tile |

Two more services watch the app itself, and only when their keys are set
([ADR-0014](../adr/0014-visits-and-error-reports.md)). Neither is told where a trip starts or ends.

| Service | Used for | Key |
|---------|----------|-----|
| [PostHog](https://posthog.com/pricing) | Visits and planned trips, from the browser | `NEXT_PUBLIC_POSTHOG_KEY`, public |
| [Sentry](https://sentry.io/pricing/) | Errors in the browser and the API | `NEXT_PUBLIC_SENTRY_DSN` and `SENTRY_DSN`, write-only |

The API uses TomTom when `TOMTOM_API_KEY` is set, and the OSRM demo server and Nominatim when
it is not ([ADR-0004](../adr/0004-routing-and-geocoding-providers.md)). Responses list the
sources that produced them, and the UI shows a notice when the development fallback is in use.

## Budget per plan

For a 1,000-mile trip at the default 25-mile interval:

| Item | Count |
|------|-------|
| TomTom requests | 2 geocodes (usually cached) and 1 to 3 routing requests |
| Weather locations | About 120 checkpoints across three routes, fewer after rounding to 0.05° and removing duplicates, plus up to 200 heatmap cells |
| Open-Meteo requests | 3 to 5 (at most 100 locations each, at most four at a time), plus one small request for the origin's time zone, cached for 7 days |

At these sizes the free Open-Meteo tier allows roughly 25 to 40 uncached plans a day. That is
enough for the assessment demo. Production should use Open-Meteo's commercial plan or another
`WeatherProvider`.

## When a service fails

| Failure | What the API returns |
|---------|----------------------|
| A place cannot be found | 422 with "We couldn't find …" |
| No drivable route | 422 with "No drivable route was found …" |
| Timeout, connection error or HTTP 5xx after one retry | 502 with a message naming the service that failed |
| Provider quota exhausted (HTTP 429) | 503 with "… is busy or over its daily limit; try again later" |

## Sources

- TomTom pricing: <https://developer.tomtom.com/pricing>
- TomTom FAQ (daily free requests, HTTP 429): <https://developer.tomtom.com/platform/documentation/status-and-support/faqs>
- TomTom Calculate Route (truck parameters, `maxAlternatives`): <https://docs.tomtom.com/routing-api/documentation/routing/calculate-route/>
- Open-Meteo terms: <https://open-meteo.com/en/terms>
- Open-Meteo pricing and limits: <https://open-meteo.com/en/pricing>
- Open-Meteo, many locations per request: <https://openmeteo.substack.com/p/weather-data-for-multiple-locations>
- OSRM API usage policy: <https://github.com/Project-OSRM/osrm-backend/wiki/API%20Usage%20Policy>
- Nominatim usage policy: <https://operations.osmfoundation.org/policies/nominatim/>
- OSM tile usage policy: <https://operations.osmfoundation.org/policies/tiles/>
- OpenRouteService restrictions (alternative routes only up to 100 km): <https://openrouteservice.org/restrictions/>
- HERE truck routing: <https://docs.here.com/routing/docs/routing-v8-truck-routing>
- HERE Limited plan: <https://www.here.com/get-started/pricing/limited-plan-restrictions>
- Mapbox pricing (no truck profile): <https://docs.mapbox.com/accounts/guides/pricing/>

Limits change. Check the live pages before relying on these numbers.

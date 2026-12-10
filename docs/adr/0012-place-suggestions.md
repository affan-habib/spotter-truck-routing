# ADR-0012: Place suggestions while typing

- Status: Proposed
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

The origin and destination were plain text fields, prefilled with a sample trip. In the first
review the prefilled places looked fixed, and a driver had to guess how to write a place so that
the geocoder would find it. Affan Habib asked for suggestions while typing. Where should they
come from?

## Decision drivers

- Keys stay on the server ([ADR-0003](0003-stateless-django-api.md)).
- Suggested names must be found by the geocoder that plans the trip
  ([ADR-0004](0004-routing-and-geocoding-providers.md)).
- TomTom's free tier allows 2,500 requests a day, shared with routing.
- The project runs locally without keys, and within every provider's usage policy.
- Suggestions must never get in the way of typing a place in full.

## Considered options

1. A small API endpoint that asks TomTom, or Open-Meteo's geocoding API without a key
2. The same endpoint with Nominatim as the keyless fallback
3. The browser calls a provider directly
4. A list of US cities shipped with the frontend

## Decision outcome

Chosen option: "option 1".

- **Endpoint:** `POST /api/places/suggest/` with `{"q": "dal"}` returns up to five names. It is a
  POST so that typed addresses stay out of access logs. Fewer than three letters return none
  without asking a provider. Answers are cached for 7 days.
- **Limits:** 30 requests a minute per address (`SUGGEST_THROTTLE_RATE`), and 800 TomTom lookups a
  day for all visitors together (`PLACE_LOOKUP_DAILY_LIMIT`), so that suggestions cannot use up the
  quota that planning needs. After that, suggestions are not available until the next UTC day, and
  trips are still planned. A slow provider is given up after 3 seconds without a retry, so waiting
  suggestions cannot keep the server's threads from planning.
- **With a TomTom key:** fuzzy search with `typeahead`, limited to cities, ZIP codes, streets and
  addresses in the United States.
- **Without a key:** Open-Meteo's geocoding API, which knows US cities and ZIP codes.
- **Browser:** a request goes out after a 250 ms pause in typing, and a newer one cancels it. The
  field follows the WAI-ARIA combobox pattern. The list says when
  it is searching, when nothing matches and when suggestions are not available, and then offers to
  use what was typed.
- **Current location:** an empty origin offers it, as maps apps do. `POST /api/places/locate/`
  turns the browser's position into a name, with TomTom's reverse geocoding or, without a key,
  Nominatim's. Nothing is asked of the browser until the driver chooses it. The position goes to
  our API and the provider; it is not in our URLs, and it is not stored with the trip.
- **Only the name is used.** The plan geocodes it as before, so a typed place and a picked one
  take the same path, and the planning contract does not change.

### Consequences

- Good, because drivers see that the fields are theirs to fill, and pick a name that exists.
- Good, because planning still works when suggestions do not.
- Bad, because suggestions use TomTom's daily quota: usually one to three requests for a new
  place. The pause, the three-letter minimum, the cache and the daily limit contain this.
- Bad, because without Redis the daily count is kept per process and starts over on a restart.
- Bad, because without a key only cities and ZIP codes are suggested, not street addresses.

### Confirmation

Adapter tests check the requests and the parsing, the short timeout and the daily limit. API tests
cover the minimum length, errors and the throttle. A browser test picks places with the mouse and
with the keyboard, and another plans a trip while suggestions fail.

## Pros and cons of the options

### Nominatim as the fallback

- Good, because it already geocodes in development.
- Bad, because its usage policy forbids autocomplete.

### The browser calls a provider directly

- Good, because it saves one hop.
- Bad, because the key would be public.

### A list of cities in the frontend

- Good, because it is instant and has no quota.
- Bad, because it adds weight to the page and has no addresses or ZIP codes.

## More information

- [TomTom fuzzy search](https://docs.tomtom.com/search-api/documentation/search-service/fuzzy-search),
  [Open-Meteo geocoding API](https://open-meteo.com/en/docs/geocoding-api),
  [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/),
  [WAI-ARIA combobox pattern](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/)
- Limits: [third-party services](../design/third-party-services.md).

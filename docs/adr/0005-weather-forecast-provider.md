# ADR-0005: Open-Meteo hourly forecasts within a per-plan location budget

- Status: Accepted
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

The risk rules need wind (mph), rain (in/hr) and snow (in/hr) at each checkpoint's ETA, and
the heatmap needs 49 hourly frames for the trip corridor. One plan needs a few hundred
locations. Which forecast source should we use, and how do we stay within its limits?

## Decision drivers

- Hourly forecasts covering the trip and 48 hours after departure.
- Units close to the brief's (mph and inches).
- Many locations per request.
- No key for development.
- Terms that allow this use.

## Considered options

1. Open-Meteo Forecast API
2. National Weather Service API (api.weather.gov)
3. OpenWeatherMap One Call 3.0
4. Tomorrow.io

## Decision outcome

Chosen option: "Open-Meteo", because it returns hourly forecasts for up to 1,000 locations per
request, in mph and inches, without a key.

- **Variables:** `wind_speed_10m` (sustained wind, mph), `wind_direction_10m` (shown, but not
  part of the risk rules), `rain` + `showers` (liquid
  precipitation over the past hour, so in/hr), `snowfall` (inches over the past hour, so
  in/hr), `temperature_2m` (°F) and `weather_code` (for the short summary text).
- **Location budget per plan:** checkpoint coordinates are rounded to 0.05° (about 3 miles)
  and de-duplicated, which merges the stretches that the three routes share. If the
  checkpoints would still need more than 300 locations (long trips at a 10-mile interval), the
  rounding step doubles until they fit. The heatmap adds at most 200 corridor cells
  ([ADR-0008](0008-corridor-heatmap.md)), so a plan never needs more than about 500 locations,
  below the free tier's 600 calls a minute. A 1,000-mile trip at the default 25-mile interval
  needs roughly 300 locations.
- **Requests:** at most 100 locations each, at most four in flight, whole UTC days from the
  departure date to the end of the needed window, cached per location and date range for 30
  minutes.
- **Departure window:** from one hour in the past to seven days ahead. Hourly forecasts beyond
  a week add little value.

### Consequences

- Good, because there is no key, and one provider serves both checkpoints and the heatmap.
- Bad, because the free API is for non-commercial use only, and allows 10,000 calls a day,
  5,000 an hour and 600 a minute. Each location counts as at least one call, so the free tier
  supports roughly 25 to 40 uncached plans a day. That suits the assessment demo. Production
  needs Open-Meteo's commercial plan, or another provider behind the `WeatherProvider`
  interface.
- Bad, because the data is licensed CC BY 4.0, so the UI must credit Open-Meteo.
- Neutral, because the wind rule uses sustained wind, not gusts, matching the brief's single
  wind value.

### Confirmation

Adapter tests check the request units and the response parsing. Planner tests check rounding,
de-duplication and the location budget. The UI shows the Open-Meteo credit next to the results.

## Pros and cons of the options

### National Weather Service API

- Good, because it is free and authoritative for the US.
- Bad, because every point needs its own grid lookup and forecast request, about seven days
  ahead at most.

### OpenWeatherMap One Call 3.0

- Good, because it is familiar.
- Bad, because it needs one call per point and a key, and charges beyond the free tier.

### Tomorrow.io

- Good, because the data is rich.
- Bad, because it needs a key, has low free limits and batches poorly.

## More information

- Limits, terms and sources: [third-party services](../design/third-party-services.md).
- Revisit if the hosted demo regularly hits the daily limit.

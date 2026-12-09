# ADR-0004: Open-Meteo for hourly forecasts

- Status: Proposed
- Date: 2026-12-10

## Context
The risk rules use wind (mph), rain (in/hr) and snow (in/hr), evaluated at each checkpoint's **ETA**. The heatmap needs 49 hourly frames for a few hundred corridor points. One plan can need 300–600 locations.

## Options
| Provider | Hourly horizon | Units / fields | Batch locations | Key |
|----------|----------------|----------------|-----------------|-----|
| **Open-Meteo** | 16 days | `wind_speed_10m`, `rain`, `snowfall`, mph and inch units | Many coordinates in one request | None (non-commercial) |
| NWS api.weather.gov | About 7 days, US only | Grid forecasts, need a grid lookup per point | No | None |
| OpenWeatherMap One Call | 48 h hourly | mm/h, conversion needed | No (one call per point) | Key, paid above the free tier |
| Tomorrow.io | 120 h | Rich | Limited | Key |

## Decision
Use Open-Meteo `/v1/forecast` with `wind_speed_unit=mph`, `precipitation_unit=inch`, and `timezone=UTC`. Fetch hourly `wind_speed_10m, rain, snowfall, temperature_2m, weather_code`, batching up to 100 coordinates per call and running calls concurrently. The hourly `rain` and `snowfall` values are totals over the preceding hour, so they map directly to in/hr.

Wind uses **sustained 10 m wind speed**, not gusts. Gusts can be added later as an extra rule if reviewers want them.

## Consequences
- No key, and few HTTP calls per plan. Cached per (lat, lng rounded to 0.01°, hour) for 30 minutes.
- The free API is for non-commercial use, which suits the assessment. Production would use the commercial Open-Meteo plan or another provider behind `WeatherProvider`.
- Departures with ETAs beyond 16 days are rejected with a clear message.

"""
Open-Meteo hourly forecasts (ADR-0005). No key is needed; the free API is for non-commercial
use, and its data is licensed CC BY 4.0, so plans credit it.
"""

from __future__ import annotations

from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime
from itertools import pairwise
from typing import Any

import httpx

from ..domain.models import HourlySeries, LatLng
from .base import DataSource, ProviderError
from .http import JsonService

BASE_URL = "https://api.open-meteo.com"
HOURLY_VARIABLES = (
    "wind_speed_10m,wind_direction_10m,rain,showers,snowfall,temperature_2m,weather_code"
)
MAX_LOCATIONS_PER_REQUEST = 100
MAX_PARALLEL_REQUESTS = 4
# The time zone only labels times, so a slow answer is not worth waiting for.
TIME_ZONE_TIMEOUT = httpx.Timeout(3.0)

# WMO weather interpretation codes, as documented by Open-Meteo.
WEATHER_CODES = {
    0: "Clear",
    1: "Mostly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Freezing fog",
    51: "Light drizzle",
    53: "Drizzle",
    55: "Heavy drizzle",
    56: "Light freezing drizzle",
    57: "Freezing drizzle",
    61: "Light rain",
    63: "Rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Freezing rain",
    71: "Light snow",
    73: "Snow",
    75: "Heavy snow",
    77: "Snow grains",
    80: "Light showers",
    81: "Showers",
    82: "Violent showers",
    85: "Snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with hail",
    99: "Thunderstorm with heavy hail",
}
UNKNOWN_CONDITIONS = "Conditions unavailable"


class OpenMeteo:
    source = DataSource("weather", "Open-Meteo (CC BY 4.0)", "https://open-meteo.com")

    def __init__(self, service: JsonService, base_url: str = BASE_URL) -> None:
        self._service = service
        self._url = base_url.rstrip("/") + "/v1/forecast"

    def hourly(
        self, points: Sequence[LatLng], first_day: date, last_day: date
    ) -> list[HourlySeries]:
        batches = [
            points[i : i + MAX_LOCATIONS_PER_REQUEST]
            for i in range(0, len(points), MAX_LOCATIONS_PER_REQUEST)
        ]
        if len(batches) <= 1:
            return [s for batch in batches for s in self._fetch(batch, first_day, last_day)]
        with ThreadPoolExecutor(max_workers=min(MAX_PARALLEL_REQUESTS, len(batches))) as pool:
            results = pool.map(lambda batch: self._fetch(batch, first_day, last_day), batches)
            return [series for batch in results for series in batch]

    def time_zone(self, point: LatLng) -> str | None:
        """Open-Meteo resolves the zone of a location when asked for `timezone=auto`."""
        response = self._service.get(
            self._url,
            {"latitude": f"{point[0]:.4f}", "longitude": f"{point[1]:.4f}", "timezone": "auto"},
            timeout=TIME_ZONE_TIMEOUT,
            retry=False,
        )
        body = self._service.json(response)
        if response.status_code != 200:
            raise ProviderError("Open-Meteo", f"HTTP {response.status_code} for a time zone")
        name = body.get("timezone") if isinstance(body, dict) else None
        return name if isinstance(name, str) and name else None

    def _fetch(
        self, points: Sequence[LatLng], first_day: date, last_day: date
    ) -> list[HourlySeries]:
        response = self._service.get(
            self._url,
            {
                "latitude": ",".join(f"{lat:.4f}" for lat, _ in points),
                "longitude": ",".join(f"{lng:.4f}" for _, lng in points),
                "hourly": HOURLY_VARIABLES,
                "wind_speed_unit": "mph",
                "precipitation_unit": "inch",
                "temperature_unit": "fahrenheit",
                "timezone": "GMT",
                "timeformat": "unixtime",
                "start_date": first_day.isoformat(),
                "end_date": last_day.isoformat(),
            },
        )
        body = self._service.json(response)
        if response.status_code != 200:
            reason = body.get("reason") if isinstance(body, dict) else None
            raise ProviderError("Open-Meteo", f"HTTP {response.status_code}: {reason}")
        items = body if isinstance(body, list) else [body]
        if len(items) != len(points):
            raise ProviderError("Open-Meteo", f"{len(items)} forecasts for {len(points)} places")
        try:
            return [parse_series(item) for item in items]
        except (KeyError, TypeError, ValueError, IndexError) as exc:
            raise ProviderError("Open-Meteo", f"unexpected forecast format: {exc!r}") from exc


def parse_series(item: dict[str, Any]) -> HourlySeries:
    """
    Turns Open-Meteo's hourly readings into one value per hour, where hour `i` runs from
    reading `i` to reading `i + 1`:

    - rain, showers and snowfall are reported as the amount over the *preceding* hour, so the
      amount that falls during hour `i` is reading `i + 1`;
    - wind is a reading at an instant, so the hour takes the higher of its two ends,
      with the direction at that end;
    - temperature is the reading at the start of the hour, for display only.
    """
    hourly = item["hourly"]
    times = hourly["time"]
    if len(times) < 2 or any(b - a != 3600 for a, b in pairwise(times)):
        raise ValueError("readings are not one hour apart")
    wind, rain, showers = hourly["wind_speed_10m"], hourly["rain"], hourly["showers"]
    snow, temperature, codes = hourly["snowfall"], hourly["temperature_2m"], hourly["weather_code"]
    direction = hourly["wind_direction_10m"]
    hours = range(len(times) - 1)
    windiest = [i if _amount(wind[i]) >= _amount(wind[i + 1]) else i + 1 for i in hours]
    return HourlySeries(
        start=datetime.fromtimestamp(times[0], tz=UTC),
        wind_mph=tuple(_amount(wind[i]) for i in windiest),
        wind_from_degrees=tuple(direction[i] for i in windiest),
        rain_in_hr=tuple(round(_amount(rain[i + 1]) + _amount(showers[i + 1]), 3) for i in hours),
        snow_in_hr=tuple(_amount(snow[i + 1]) for i in hours),
        temperature_f=tuple(temperature[i] for i in hours),
        summary=tuple(WEATHER_CODES.get(codes[i + 1], UNKNOWN_CONDITIONS) for i in hours),
    )


def _amount(value: float | None) -> float:
    """Open-Meteo sends `null` where a model has no value; count it as none."""
    return 0.0 if value is None else float(value)

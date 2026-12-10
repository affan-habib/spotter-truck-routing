"""In-memory providers and route builders for tests. Nothing here makes network calls."""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from datetime import UTC, date, datetime, time, timedelta
from itertools import pairwise

from planning.domain.geo import cumulative_miles, haversine_miles, route_geometry
from planning.domain.models import HourlySeries, LatLng, Place, RouteGeometry, Weather
from planning.providers.base import DataSource, NoRouteFound, PlaceNotFound

CALM = Weather(
    wind_mph=5.0,
    wind_from_degrees=270.0,
    rain_in_hr=0.0,
    snow_in_hr=0.0,
    temperature_f=50.0,
    summary="Clear",
)


def weather(wind: float = 5.0, rain: float = 0.0, snow: float = 0.0) -> Weather:
    return Weather(
        wind_mph=wind,
        wind_from_degrees=270.0,
        rain_in_hr=rain,
        snow_in_hr=snow,
        temperature_f=50.0,
        summary="Test",
    )


def line(*stops: LatLng, mph: float = 60.0, step_miles: float = 1.0) -> RouteGeometry:
    """A route through `stops`, with a point about every `step_miles`, driven at a steady speed."""
    points = [stops[0]]
    for (lat1, lng1), (lat2, lng2) in pairwise(stops):
        count = max(1, math.ceil(haversine_miles((lat1, lng1), (lat2, lng2)) / step_miles))
        points += [
            (lat1 + (lat2 - lat1) * i / count, lng1 + (lng2 - lng1) * i / count)
            for i in range(1, count + 1)
        ]
    miles = cumulative_miles(points)
    return route_geometry(points, {i: m / mph * 3600 for i, m in enumerate(miles)})


class FakeGeocoder:
    source = DataSource("geocoding", "Test geocoder", "https://geocoder.test")

    def __init__(self, places: dict[str, LatLng]) -> None:
        self.places = places
        self.queries: list[str] = []

    def geocode(self, query: str) -> Place:
        self.queries.append(query)
        if query not in self.places:
            raise PlaceNotFound(query)
        lat, lng = self.places[query]
        return Place(query, lat, lng)


class FakeRouter:
    """Returns `routes` when asked without a via point, then each of `via_results` in turn."""

    source = DataSource("routing", "Test router", "https://router.test")
    notice: str | None = None

    def __init__(
        self,
        routes: Sequence[RouteGeometry],
        via_results: Sequence[RouteGeometry | Exception] = (),
    ) -> None:
        self._routes = list(routes)
        self._via_results = list(via_results)
        self.calls: list[dict] = []

    def routes(
        self,
        origin: LatLng,
        destination: LatLng,
        *,
        via: LatLng | None = None,
        alternatives: int = 0,
        departure: datetime,
        gross_weight_lb: int,
    ) -> list[RouteGeometry]:
        self.calls.append(
            {
                "via": via,
                "alternatives": alternatives,
                "departure": departure,
                "gross_weight_lb": gross_weight_lb,
            }
        )
        if via is None:
            return list(self._routes)
        if not self._via_results:
            raise NoRouteFound()
        result = self._via_results.pop(0)
        if isinstance(result, Exception):
            raise result
        return [result]


class FakeWeather:
    """Hourly series built from `conditions(place, start of hour)`, shaped like Open-Meteo's."""

    source = DataSource("weather", "Test weather", "https://weather.test")

    def __init__(self, conditions: Callable[[LatLng, datetime], Weather] | None = None) -> None:
        self.conditions = conditions or (lambda place, moment: CALM)
        self.calls: list[tuple[list[LatLng], date, date]] = []
        self.zone: str | None | Exception = "America/Denver"

    def time_zone(self, point: LatLng) -> str | None:
        if isinstance(self.zone, Exception):
            raise self.zone
        return self.zone

    def hourly(
        self, points: Sequence[LatLng], first_day: date, last_day: date
    ) -> list[HourlySeries]:
        self.calls.append((list(points), first_day, last_day))
        start = datetime.combine(first_day, time(), UTC)
        # Readings every hour of every day; each hour runs from one reading to the next.
        hours = ((last_day - first_day).days + 1) * 24 - 1
        series = []
        for point in points:
            values = [self.conditions(point, start + timedelta(hours=h)) for h in range(hours)]
            series.append(
                HourlySeries(
                    start=start,
                    wind_mph=tuple(v.wind_mph for v in values),
                    wind_from_degrees=tuple(v.wind_from_degrees for v in values),
                    rain_in_hr=tuple(v.rain_in_hr for v in values),
                    snow_in_hr=tuple(v.snow_in_hr for v in values),
                    temperature_f=tuple(v.temperature_f for v in values),
                    summary=tuple(v.summary for v in values),
                )
            )
        return series

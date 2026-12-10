"""
Caching wrappers around the providers. They implement the same Protocols, so the planner does
not know whether an answer came from the cache.

- Geocodes and place suggestions are kept for 7 days: places do not move.
- Routes are kept for 30 minutes, keyed by both ends, the via point, the departure hour and the
  gross weight.
- Time zones are kept for 7 days, like geocodes.
- Forecasts are kept for 30 minutes per location and date range. Models update every hour or
  so, and the cache is what keeps repeated plans within Open-Meteo's free quota.
"""

from __future__ import annotations

import hashlib
from collections.abc import Sequence
from datetime import UTC, date, datetime

from django.core.cache.backends.base import BaseCache

from ..domain.models import HourlySeries, LatLng, Place, RouteGeometry
from .base import Geocoder, PlaceSuggester, ProviderBusy, Router, WeatherProvider

GEOCODE_TTL_SECONDS = 7 * 24 * 3600
ROUTE_TTL_SECONDS = 30 * 60
WEATHER_TTL_SECONDS = 30 * 60
TIME_ZONE_TTL_SECONDS = 7 * 24 * 3600
DAY_SECONDS = 24 * 3600


def cache_key(kind: str, *parts: object) -> str:
    digest = hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest()[:40]
    return f"planning:{kind}:{digest}"


class DailyBudget:
    """
    Caps the provider requests of one kind in a UTC day, across all visitors. Place lookups share
    TomTom's daily quota with planning, so without a cap one visitor could use up everyone's plans.
    The count lives in the cache: per process, or shared when the cache is Redis.
    """

    def __init__(self, service: str, limit: int, cache: BaseCache) -> None:
        self._service = service
        self._limit = limit
        self._cache = cache

    def spend(self) -> None:
        """Counts one request, or raises `ProviderBusy` when the day's requests are used up."""
        key = cache_key("budget", self._service, datetime.now(UTC).date())
        used = 1 if self._cache.add(key, 1, DAY_SECONDS) else self._cache.incr(key)
        if used > self._limit:
            raise ProviderBusy(self._service, f"daily budget of {self._limit} place lookups used")


class CachedGeocoder:
    def __init__(
        self, inner: Geocoder, cache: BaseCache, budget: DailyBudget | None = None
    ) -> None:
        self._inner = inner
        self._cache = cache
        self._budget = budget  # for naming positions; the geocodes of a plan are never refused
        self.source = inner.source

    def geocode(self, query: str) -> Place:
        key = cache_key("geocode", self.source.name, " ".join(query.casefold().split()))
        place = self._cache.get(key)
        if place is None:
            place = self._inner.geocode(query)
            self._cache.set(key, place, GEOCODE_TTL_SECONDS)
        return place

    def name_at(self, point: LatLng) -> str:
        key = cache_key("name-at", self.source.name, _coordinates(point))
        name = self._cache.get(key)
        if name is None:
            if self._budget:
                self._budget.spend()
            name = self._inner.name_at(point)
            self._cache.set(key, name, GEOCODE_TTL_SECONDS)
        return name


class CachedSuggester:
    def __init__(
        self, inner: PlaceSuggester, cache: BaseCache, budget: DailyBudget | None = None
    ) -> None:
        self._inner = inner
        self._cache = cache
        self._budget = budget

    def suggest(self, query: str) -> list[str]:
        query = " ".join(query.casefold().split())
        key = cache_key("suggest", type(self._inner).__name__, query)
        names = self._cache.get(key)
        if names is None:
            if self._budget:
                self._budget.spend()
            names = self._inner.suggest(query)
            self._cache.set(key, names, GEOCODE_TTL_SECONDS)
        return names


class CachedRouter:
    def __init__(self, inner: Router, cache: BaseCache) -> None:
        self._inner = inner
        self._cache = cache
        self.source = inner.source
        self.notice = inner.notice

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
        key = cache_key(
            "routes",
            self.source.name,
            _coordinates(origin),
            _coordinates(destination),
            _coordinates(via) if via else "-",
            alternatives,
            departure.replace(minute=0, second=0, microsecond=0).isoformat(),
            gross_weight_lb,
        )
        routes = self._cache.get(key)
        if routes is None:
            routes = self._inner.routes(
                origin,
                destination,
                via=via,
                alternatives=alternatives,
                departure=departure,
                gross_weight_lb=gross_weight_lb,
            )
            self._cache.set(key, routes, ROUTE_TTL_SECONDS)
        return routes


class CachedWeather:
    def __init__(self, inner: WeatherProvider, cache: BaseCache) -> None:
        self._inner = inner
        self._cache = cache
        self.source = inner.source

    def hourly(
        self, points: Sequence[LatLng], first_day: date, last_day: date
    ) -> list[HourlySeries]:
        keys = [
            cache_key(
                "weather-with-direction", self.source.name, _coordinates(p), first_day, last_day
            )
            for p in points
        ]
        found: dict[str, HourlySeries] = self._cache.get_many(keys)
        missing = [i for i, key in enumerate(keys) if key not in found]
        if missing:
            fetched = self._inner.hourly([points[i] for i in missing], first_day, last_day)
            new = {keys[i]: series for i, series in zip(missing, fetched, strict=True)}
            self._cache.set_many(new, WEATHER_TTL_SECONDS)
            found.update(new)
        return [found[key] for key in keys]

    def time_zone(self, point: LatLng) -> str | None:
        key = cache_key("time-zone", self.source.name, _coordinates(point))
        name = self._cache.get(key)
        if name is None:
            name = self._inner.time_zone(point)
            if name is not None:
                self._cache.set(key, name, TIME_ZONE_TTL_SECONDS)
        return name


def _coordinates(point: LatLng) -> str:
    return f"{point[0]:.5f},{point[1]:.5f}"

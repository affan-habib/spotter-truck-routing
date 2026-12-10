"""
Interfaces the planner depends on, and the errors providers raise.

Adapters for real services live next to this module. The planner only sees these Protocols,
so a provider can be replaced, wrapped in a cache or faked in tests.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from typing import Protocol

from ..domain.models import HourlySeries, LatLng, Place, RouteGeometry


@dataclass(frozen=True)
class DataSource:
    """A service whose data appears in a plan. Listed in responses for attribution."""

    role: str  # "routing", "geocoding" or "weather"
    name: str
    url: str


class PlanningError(Exception):
    """An error with a message that can be shown to the driver as it is."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class PlaceNotFound(PlanningError):
    def __init__(self, query: str) -> None:
        super().__init__(
            f"We couldn't find “{query}”. Try a city and state, for example “Denver, CO”."
        )
        self.query = query


class OutsideCoverage(PlanningError):
    def __init__(self) -> None:
        super().__init__(
            "Trips can only start in the United States, and you seem to be somewhere else. "
            "Type a US city, address or ZIP code."
        )


class NoRouteFound(PlanningError):
    def __init__(self, message: str = "No drivable route was found between these places.") -> None:
        super().__init__(message)


class ProviderError(PlanningError):
    """A provider failed, timed out or answered with something unusable (HTTP 502)."""

    def __init__(self, service: str, detail: str) -> None:
        super().__init__(f"We couldn't get an answer from {service}. Try again in a moment.")
        self.service = service
        self.detail = detail  # for logs only: may name status codes, never keys

    def __str__(self) -> str:
        return f"{self.service}: {self.detail}"


class ProviderBusy(ProviderError):
    """A provider refused the request because of its rate limit or daily quota (HTTP 503)."""

    def __init__(self, service: str, detail: str = "rate limit or quota reached") -> None:
        super().__init__(service, detail)
        name = service[:1].upper() + service[1:]
        self.message = f"{name} is busy or over its daily limit. Try again later."


MAX_SUGGESTIONS = 5


def unique_names(names: Iterable[str | None]) -> list[str]:
    """The first `MAX_SUGGESTIONS` different names, in order, without empty ones."""
    return list(dict.fromkeys(name for name in names if name))[:MAX_SUGGESTIONS]


class Geocoder(Protocol):
    source: DataSource

    def geocode(self, query: str) -> Place: ...

    def name_at(self, point: LatLng) -> str:
        """
        The name of the place at `point`, which `geocode` finds again. Raises `OutsideCoverage`
        when it is not in the US.
        """
        ...


class PlaceSuggester(Protocol):
    def suggest(self, query: str) -> list[str]:
        """Names of places in the US that start with or match `query`, best first. May be empty."""
        ...


class Router(Protocol):
    source: DataSource
    notice: str | None
    """Shown with every plan that uses this router, or `None`."""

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
        """The provider's routes, its primary route first. Raises `NoRouteFound` if none exist."""
        ...


class WeatherProvider(Protocol):
    source: DataSource

    def hourly(
        self, points: Sequence[LatLng], first_day: date, last_day: date
    ) -> list[HourlySeries]:
        """One series per point, in the same order, covering whole UTC days."""
        ...

    def time_zone(self, point: LatLng) -> str | None:
        """The IANA name of the time zone at `point`, such as "America/Denver", if known."""
        ...

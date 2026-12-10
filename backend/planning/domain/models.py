"""Domain types for route planning. Pure Python: no Django or HTTP imports."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import IntEnum

LatLng = tuple[float, float]
"""(latitude, longitude) in degrees."""


class RiskLevel(IntEnum):
    """Risk levels from the brief, ordered so that `max()` picks the most severe."""

    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4

    @property
    def wire_name(self) -> str:
        """The value used in the API: "low" … "no_travel"."""
        return self.name.lower()

    @property
    def label(self) -> str:
        """The name shown to people: "Low" … "No Travel"."""
        return self.name.replace("_", " ").title()


@dataclass(frozen=True)
class Place:
    name: str
    lat: float
    lng: float

    @property
    def position(self) -> LatLng:
        return (self.lat, self.lng)


@dataclass(frozen=True)
class Weather:
    """Conditions for one hour at one place, in the brief's units."""

    wind_mph: float
    wind_from_degrees: float | None  # where the wind comes from; for display only
    rain_in_hr: float
    snow_in_hr: float
    temperature_f: float | None
    summary: str


@dataclass(frozen=True)
class HourlySeries:
    """
    Hourly weather at one place, stored as columns so it caches compactly.

    Index `i` covers the hour that starts at `start + i hours`.
    """

    start: datetime
    wind_mph: tuple[float, ...]
    wind_from_degrees: tuple[float | None, ...]
    rain_in_hr: tuple[float, ...]
    snow_in_hr: tuple[float, ...]
    temperature_f: tuple[float | None, ...]
    summary: tuple[str, ...]

    def __post_init__(self) -> None:
        columns = (
            self.wind_from_degrees,
            self.rain_in_hr,
            self.snow_in_hr,
            self.temperature_f,
            self.summary,
        )
        if any(len(column) != len(self.wind_mph) for column in columns):
            raise ValueError("Every weather column needs one value per hour.")

    @property
    def end(self) -> datetime:
        """The end of the last hour covered."""
        return self.start + timedelta(hours=len(self.wind_mph))

    def at(self, moment: datetime) -> Weather:
        """The weather for the hour that contains `moment`."""
        index = int((moment - self.start) // timedelta(hours=1))
        if not 0 <= index < len(self.wind_mph):
            raise ValueError(f"{moment.isoformat()} is outside the forecast window.")
        return Weather(
            wind_mph=self.wind_mph[index],
            wind_from_degrees=self.wind_from_degrees[index],
            rain_in_hr=self.rain_in_hr[index],
            snow_in_hr=self.snow_in_hr[index],
            temperature_f=self.temperature_f[index],
            summary=self.summary[index],
        )


@dataclass(frozen=True)
class RouteGeometry:
    """A drivable route: its points, with the distance and the driving time to each of them."""

    points: tuple[LatLng, ...]
    cumulative_miles: tuple[float, ...]
    cumulative_seconds: tuple[float, ...]

    def __post_init__(self) -> None:
        if not len(self.points) == len(self.cumulative_miles) == len(self.cumulative_seconds):
            raise ValueError("Each route point needs a distance and a time.")
        if len(self.points) < 2:
            raise ValueError("A route needs at least two points.")

    @property
    def distance_miles(self) -> float:
        return self.cumulative_miles[-1]

    @property
    def duration_seconds(self) -> float:
        return self.cumulative_seconds[-1]


@dataclass(frozen=True)
class Checkpoint:
    index: int
    mile: float
    position: LatLng
    eta: datetime
    weather: Weather
    level: RiskLevel
    reasons: tuple[str, ...]


@dataclass(frozen=True)
class RouteSummary:
    miles_by_level: dict[RiskLevel, float]
    average_risk: float
    worst_level: RiskLevel


@dataclass(frozen=True)
class PlannedRoute:
    id: str
    name: str
    geometry: RouteGeometry
    checkpoints: tuple[Checkpoint, ...]
    summary: RouteSummary

    @property
    def duration_seconds(self) -> float:
        return self.geometry.duration_seconds

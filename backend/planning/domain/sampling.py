"""Checkpoint placement along a route and the estimated time of arrival at each one."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

from .geo import interpolate_point, interpolate_value
from .models import LatLng, RouteGeometry

# A regular checkpoint this close to the destination is dropped, so the last stretch is never
# a sliver of a mile.
MIN_LAST_STRETCH_MILES = 0.5


@dataclass(frozen=True)
class Sample:
    """Where a checkpoint is and when the truck is expected to be there."""

    mile: float
    position: LatLng
    eta: datetime


def checkpoint_miles(distance_miles: float, interval_miles: float) -> list[float]:
    """Miles 0, k, 2k, … along the route, always ending at the destination."""
    if interval_miles <= 0:
        raise ValueError("The sampling interval must be positive.")
    miles: list[float] = []
    mile = 0.0
    while mile < distance_miles - MIN_LAST_STRETCH_MILES or not miles:
        miles.append(mile)
        mile += interval_miles
    miles.append(distance_miles)
    return miles


def place_checkpoints(
    geometry: RouteGeometry, interval_miles: float, departure: datetime
) -> list[Sample]:
    """
    Checkpoints every `interval_miles`, plus the destination. Each ETA is the departure time
    plus the driving time to that point, taken from the route's own timing, so slow and fast
    stretches keep their real speeds.
    """
    return [
        Sample(
            mile=mile,
            position=interpolate_point(geometry.points, geometry.cumulative_miles, mile),
            eta=departure
            + timedelta(
                seconds=interpolate_value(
                    geometry.cumulative_miles, geometry.cumulative_seconds, mile
                )
            ),
        )
        for mile in checkpoint_miles(geometry.distance_miles, interval_miles)
    ]

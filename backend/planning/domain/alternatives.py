"""
Finding up to three distinct routes (ADR-0004).

When the routing provider returns fewer than three routes, the planner asks for more through
via points offset sideways from the fastest route's midpoint, and keeps a candidate only if it
is reasonably quick and mostly different from the routes already kept.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

from .geo import (
    PointIndex,
    from_local_miles,
    haversine_miles,
    interpolate_point,
    local_miles,
    sample_points,
)
from .models import LatLng, RouteGeometry

# Sideways offsets as a fraction of the straight-line distance: left and right, near then far.
VIA_OFFSETS = (0.12, -0.12, 0.25, -0.25)
MAX_DURATION_RATIO = 1.5
MAX_SHARED_FRACTION = 0.8
SHARED_WITHIN_MILES = 2.0
SAMPLE_STEP_MILES = 1.0


def via_points(origin: LatLng, destination: LatLng, fastest: RouteGeometry) -> list[LatLng]:
    """Candidate via points, in the order they should be tried."""
    midpoint = interpolate_point(
        fastest.points, fastest.cumulative_miles, fastest.distance_miles / 2
    )
    straight = haversine_miles(origin, destination)
    east, north = local_miles(origin, destination)
    length = math.hypot(east, north) or 1.0
    # Unit vector pointing left of the direction of travel.
    left_east, left_north = -north / length, east / length
    return [
        from_local_miles(midpoint, left_east * straight * f, left_north * straight * f)
        for f in VIA_OFFSETS
    ]


def shared_fraction(candidate: RouteGeometry, kept: Sequence[RouteGeometry]) -> float:
    """The share of the candidate's length that lies within 2 miles of a route already kept."""
    if not kept:
        return 0.0
    index = PointIndex(
        (point for route in kept for point in sample_points(route, SAMPLE_STEP_MILES)),
        SHARED_WITHIN_MILES,
    )
    samples = sample_points(candidate, SAMPLE_STEP_MILES)
    return sum(index.has_point_near(point) for point in samples) / len(samples)


def is_distinct(
    candidate: RouteGeometry, kept: Sequence[RouteGeometry], fastest_seconds: float
) -> bool:
    """At most 1.5 times the fastest travel time, and less than 80 % shared with kept routes."""
    return (
        candidate.duration_seconds <= MAX_DURATION_RATIO * fastest_seconds
        and shared_fraction(candidate, kept) < MAX_SHARED_FRACTION
    )

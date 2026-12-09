"""Geometry on (lat, lng) degrees. Distances are statute miles."""

from __future__ import annotations

import math
from bisect import bisect_right
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from itertools import pairwise

from .models import LatLng, RouteGeometry

EARTH_RADIUS_MILES = 3958.8
MILES_PER_DEGREE = math.pi * EARTH_RADIUS_MILES / 180  # along a meridian, about 69.1


def haversine_miles(a: LatLng, b: LatLng) -> float:
    lat1, lng1, lat2, lng2 = map(math.radians, (*a, *b))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_MILES * math.asin(min(1.0, math.sqrt(h)))


def flat_miles(a: LatLng, b: LatLng) -> float:
    """Fast equirectangular distance; accurate to well under 1 % over tens of miles."""
    mean_lat = math.radians((a[0] + b[0]) / 2)
    dx = (b[1] - a[1]) * math.cos(mean_lat)
    dy = b[0] - a[0]
    return math.hypot(dx, dy) * MILES_PER_DEGREE


def cumulative_miles(points: Sequence[LatLng]) -> list[float]:
    total = 0.0
    out = [0.0]
    for a, b in pairwise(points):
        total += haversine_miles(a, b)
        out.append(total)
    return out


def locate(cumulative: Sequence[float], mile: float) -> tuple[int, float]:
    """Segment `i` and fraction `t` such that `mile` lies `t` of the way from point i to i + 1."""
    if mile <= cumulative[0]:
        return 0, 0.0
    if mile >= cumulative[-1]:
        return len(cumulative) - 2, 1.0
    i = bisect_right(cumulative, mile) - 1
    span = cumulative[i + 1] - cumulative[i]
    return i, (mile - cumulative[i]) / span if span > 0 else 0.0


def interpolate_point(points: Sequence[LatLng], cumulative: Sequence[float], mile: float) -> LatLng:
    i, t = locate(cumulative, mile)
    (lat1, lng1), (lat2, lng2) = points[i], points[i + 1]
    return (lat1 + (lat2 - lat1) * t, lng1 + (lng2 - lng1) * t)


def interpolate_value(cumulative: Sequence[float], values: Sequence[float], mile: float) -> float:
    i, t = locate(cumulative, mile)
    return values[i] + (values[i + 1] - values[i]) * t


def route_geometry(points: Sequence[LatLng], known_seconds: Mapping[int, float]) -> RouteGeometry:
    """
    Builds a route from its points and the elapsed driving time known at some of them.

    Index 0 and the last index must be known. Between known indices, time is interpolated by
    distance, so each stretch keeps the average speed that the provider reported for it.
    """
    last = len(points) - 1
    if 0 not in known_seconds or last not in known_seconds:
        raise ValueError("The first and last points need a known time.")
    miles = cumulative_miles(points)
    seconds = [0.0] * len(points)
    anchors = sorted(i for i in known_seconds if 0 <= i <= last)
    for a, b in pairwise(anchors):
        t_a, t_b = known_seconds[a], max(known_seconds[a], known_seconds[b])
        span = miles[b] - miles[a]
        for i in range(a, b + 1):
            fraction = (miles[i] - miles[a]) / span if span > 0 else (i - a) / (b - a)
            seconds[i] = t_a + (t_b - t_a) * fraction
    return RouteGeometry(tuple(points), tuple(miles), tuple(seconds))


def local_miles(origin: LatLng, point: LatLng) -> tuple[float, float]:
    """`point` relative to `origin` in miles (x east, y north), on a flat local projection."""
    x = (point[1] - origin[1]) * MILES_PER_DEGREE * math.cos(math.radians(origin[0]))
    y = (point[0] - origin[0]) * MILES_PER_DEGREE
    return x, y


def from_local_miles(origin: LatLng, x: float, y: float) -> LatLng:
    lat = origin[0] + y / MILES_PER_DEGREE
    lng = origin[1] + x / (MILES_PER_DEGREE * math.cos(math.radians(origin[0])))
    return (lat, lng)


def simplify(points: Sequence[LatLng], tolerance_deg: float) -> list[LatLng]:
    """
    Douglas–Peucker simplification in degree space, good enough for drawing on a map. Points
    closer than the tolerance to the previous kept point are dropped first, which makes the
    main pass much faster on dense provider geometry.
    """
    if len(points) < 3:
        return list(points)
    tolerance_sq = tolerance_deg**2
    sparse = [points[0]]
    for point in points[1:-1]:
        last = sparse[-1]
        if (point[0] - last[0]) ** 2 + (point[1] - last[1]) ** 2 > tolerance_sq:
            sparse.append(point)
    sparse.append(points[-1])
    points = sparse
    if len(points) < 3:
        return list(points)

    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        start, end = stack.pop()
        (ay, ax), (by, bx) = points[start], points[end]
        dx, dy = bx - ax, by - ay
        length_sq = dx * dx + dy * dy
        farthest, farthest_sq = -1, tolerance_sq
        for i in range(start + 1, end):
            py, px = points[i]
            t = (
                0.0
                if length_sq == 0
                else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length_sq))
            )
            distance_sq = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            if distance_sq > farthest_sq:
                farthest, farthest_sq = i, distance_sq
        if farthest != -1:
            keep[farthest] = True
            stack.append((start, farthest))
            stack.append((farthest, end))
    return [p for p, k in zip(points, keep, strict=True) if k]


def sample_points(geometry: RouteGeometry, step_miles: float) -> list[LatLng]:
    """Points every `step_miles` along a route, including both ends."""
    count = max(1, math.ceil(geometry.distance_miles / step_miles))
    return [
        interpolate_point(
            geometry.points, geometry.cumulative_miles, geometry.distance_miles * i / count
        )
        for i in range(count + 1)
    ]


class PointIndex:
    """
    Answers "is any indexed point within `radius_miles` of this point?" without comparing
    every pair.

    Points go into buckets at least `radius_miles` wide, so any point within the radius is in
    the same bucket as the query or in one of its eight neighbours.
    """

    def __init__(self, points: Iterable[LatLng], radius_miles: float) -> None:
        points = list(points)
        self._radius = radius_miles
        self._lat_step = radius_miles / MILES_PER_DEGREE
        # Longitude degrees shrink towards the poles: size the buckets for the highest latitude.
        highest = min(89.0, max((abs(lat) for lat, _ in points), default=0.0) + self._lat_step)
        self._lng_step = radius_miles / (MILES_PER_DEGREE * math.cos(math.radians(highest)))
        self._buckets: defaultdict[tuple[int, int], list[LatLng]] = defaultdict(list)
        for point in points:
            self._buckets[self._bucket(point)].append(point)

    def _bucket(self, point: LatLng) -> tuple[int, int]:
        return (math.floor(point[0] / self._lat_step), math.floor(point[1] / self._lng_step))

    def has_point_near(self, point: LatLng) -> bool:
        row, col = self._bucket(point)
        return any(
            flat_miles(point, other) <= self._radius
            for d_row in (-1, 0, 1)
            for d_col in (-1, 0, 1)
            for other in self._buckets.get((row + d_row, col + d_col), ())
        )


def mercator_y(lat: float) -> float:
    """Web Mercator y for a latitude, in the same units as longitude radians."""
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


def lat_from_mercator_y(y: float) -> float:
    return math.degrees(2 * math.atan(math.exp(y)) - math.pi / 2)

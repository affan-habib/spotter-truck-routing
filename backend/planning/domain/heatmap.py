"""
The corridor heatmap (ADR-0008): a grid of risk levels around the routes, one frame per hour.

Cells are square in Web Mercator and rows are evenly spaced in Mercator y, so the browser can
stretch the grid over its bounds as a single image. Row 0 is the northern edge.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from .geo import PointIndex, lat_from_mercator_y, mercator_y, sample_points
from .models import LatLng, RiskLevel, RouteGeometry, Weather
from .risk import classify

PADDING_DEG = 0.5
MAX_CELLS_LONG_SIDE = 48
CORRIDOR_MILES = 40.0
MAX_CORRIDOR_CELLS = 200
HOURS = 49  # frame 0 is the departure hour, frame 48 is 48 hours later
ROUTE_SAMPLE_MILES = 5.0


@dataclass(frozen=True)
class HeatmapGrid:
    south: float
    west: float
    north: float
    east: float
    rows: int
    cols: int
    centres: tuple[LatLng, ...]
    """Centre of every cell, row by row from the north."""
    inside: tuple[bool, ...]
    """Whether each cell's centre is within the corridor."""

    @property
    def corridor_cells(self) -> list[LatLng]:
        return [centre for centre, keep in zip(self.centres, self.inside, strict=True) if keep]


@dataclass(frozen=True)
class Heatmap:
    grid: HeatmapGrid
    levels: tuple[tuple[RiskLevel | None, ...], ...]
    """`levels[hour][row * cols + col]`."""


def build_grid(routes: Sequence[RouteGeometry]) -> HeatmapGrid:
    """
    Pads the routes' bounding box and divides it into at most 48 cells on the long side. Cells
    whose centre is more than 40 miles from every route stay empty. While more than 200 cells
    are inside the corridor, the cells grow.
    """
    if not routes:
        raise ValueError("A heatmap needs at least one route.")
    lats = [lat for route in routes for lat, _ in route.points]
    lngs = [lng for route in routes for _, lng in route.points]
    south, north = min(lats) - PADDING_DEG, max(lats) + PADDING_DEG
    west, east = min(lngs) - PADDING_DEG, max(lngs) + PADDING_DEG
    corridor = PointIndex(
        (point for route in routes for point in sample_points(route, ROUTE_SAMPLE_MILES)),
        CORRIDOR_MILES,
    )

    long_side = MAX_CELLS_LONG_SIDE
    while True:
        grid = _grid(south, west, north, east, long_side, corridor)
        inside = len(grid.corridor_cells)
        if inside <= MAX_CORRIDOR_CELLS or long_side == 1:
            return grid
        shrink = math.floor(long_side * math.sqrt(MAX_CORRIDOR_CELLS / inside))
        long_side = max(1, min(long_side - 1, shrink))


def _grid(
    south: float, west: float, north: float, east: float, long_side: int, corridor: PointIndex
) -> HeatmapGrid:
    y_south = mercator_y(south)
    x_span = math.radians(east - west)
    y_span = mercator_y(north) - y_south
    cell = max(x_span, y_span) / long_side
    cols = max(1, math.ceil(x_span / cell - 1e-9))
    rows = max(1, math.ceil(y_span / cell - 1e-9))
    y_north = y_south + rows * cell

    centres = [
        (lat_from_mercator_y(y_north - (row + 0.5) * cell), west + math.degrees((col + 0.5) * cell))
        for row in range(rows)
        for col in range(cols)
    ]

    return HeatmapGrid(
        south=south,
        west=west,
        north=lat_from_mercator_y(y_north),
        east=west + math.degrees(cols * cell),
        rows=rows,
        cols=cols,
        centres=tuple(centres),
        inside=tuple(corridor.has_point_near(centre) for centre in centres),
    )


def hourly_levels(
    grid: HeatmapGrid,
    weather_at: Callable[[LatLng, datetime], Weather],
    first_hour: datetime,
    load_lb: int,
) -> Heatmap:
    """Classifies every corridor cell for each of the 49 hours, with the checkpoints' rules."""
    frames = []
    for hour in range(HOURS):
        moment = first_hour + timedelta(hours=hour)
        frames.append(
            tuple(
                classify(weather_at(centre, moment), load_lb)[0] if keep else None
                for centre, keep in zip(grid.centres, grid.inside, strict=True)
            )
        )
    return Heatmap(grid=grid, levels=tuple(frames))

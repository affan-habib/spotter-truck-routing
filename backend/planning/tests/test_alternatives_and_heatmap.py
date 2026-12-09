import math
from datetime import UTC, datetime, timedelta

import pytest

from planning.domain.alternatives import is_distinct, shared_fraction, via_points
from planning.domain.geo import flat_miles, haversine_miles, mercator_y, sample_points
from planning.domain.heatmap import (
    CORRIDOR_MILES,
    HOURS,
    MAX_CELLS_LONG_SIDE,
    MAX_CORRIDOR_CELLS,
    PADDING_DEG,
    ROUTE_SAMPLE_MILES,
    build_grid,
    hourly_levels,
)
from planning.domain.models import RiskLevel
from planning.tests.fakes import CALM, line, weather

ORIGIN, DESTINATION = (40.0, -100.0), (40.0, -96.0)


def test_via_points_go_left_then_right_near_then_far():
    fastest = line(ORIGIN, DESTINATION)
    midpoint = (40.0, -98.0)
    straight = haversine_miles(ORIGIN, DESTINATION)

    vias = via_points(ORIGIN, DESTINATION, fastest)

    # Travelling east, left is north.
    assert [via[0] > 40 for via in vias] == [True, False, True, False]
    offsets = [haversine_miles(midpoint, via) / straight for via in vias]
    assert offsets == pytest.approx([0.12, 0.12, 0.25, 0.25], rel=0.01)


def test_shared_fraction_measures_overlap():
    route = line(ORIGIN, DESTINATION)
    parallel = line((40.5, -100.0), (40.5, -96.0))  # about 35 miles north
    half_shared = line(ORIGIN, (40.0, -98.0), (41.0, -96.0))

    assert shared_fraction(route, [route]) == 1.0
    assert shared_fraction(parallel, [route]) == 0.0
    assert shared_fraction(half_shared, [route]) == pytest.approx(0.45, abs=0.1)
    assert shared_fraction(route, []) == 0.0


def test_distinct_routes_must_be_different_and_not_much_slower():
    kept = [line(ORIGIN, DESTINATION)]
    north = line(ORIGIN, (40.8, -98.0), DESTINATION)
    slow_north = line(ORIGIN, (40.8, -98.0), DESTINATION, mph=30)
    fastest = kept[0].duration_seconds

    assert is_distinct(north, kept, fastest)
    assert not is_distinct(kept[0], kept, fastest)
    assert not is_distinct(slow_north, kept, fastest)


def test_grid_covers_the_padded_routes_with_square_mercator_cells():
    grid = build_grid([line(ORIGIN, DESTINATION)])

    assert (grid.south, grid.west) == pytest.approx((40 - PADDING_DEG, -100 - PADDING_DEG))
    assert grid.north >= 40 + PADDING_DEG - 1e-9
    assert grid.east >= -96 + PADDING_DEG - 1e-9
    assert max(grid.rows, grid.cols) <= MAX_CELLS_LONG_SIDE
    cell_width = math.radians(grid.east - grid.west) / grid.cols
    cell_height = (mercator_y(grid.north) - mercator_y(grid.south)) / grid.rows
    assert cell_width == pytest.approx(cell_height)
    assert len(grid.centres) == grid.rows * grid.cols


def test_only_cells_near_a_route_are_in_the_corridor():
    # A diagonal route, so the corners of its bounding box are far from it.
    route = line((38.0, -100.0), (42.0, -96.0))
    dense = sample_points(route, 0.5)

    grid = build_grid([route])

    def miles_to_route(centre):
        return min(flat_miles(centre, p) for p in dense)

    pairs = list(zip(grid.centres, grid.inside, strict=True))
    inside = [miles_to_route(centre) for centre, keep in pairs if keep]
    outside = [miles_to_route(centre) for centre, keep in pairs if not keep]
    assert inside and outside
    assert max(inside) <= CORRIDOR_MILES + 0.5
    # The route is sampled every 5 miles, so the edge can be up to 2.5 miles inside 40 miles.
    assert min(outside) > CORRIDOR_MILES - ROUTE_SAMPLE_MILES / 2


def test_cells_grow_when_the_corridor_would_need_more_than_200():
    # On a 100-mile trip the 40-mile corridor covers the whole padded box: 48 × 16 cells.
    grid = build_grid([line((40.0, -100.0), (40.0, -98.0))])

    assert 0 < len(grid.corridor_cells) <= MAX_CORRIDOR_CELLS
    assert max(grid.rows, grid.cols) < MAX_CELLS_LONG_SIDE


def test_coast_to_coast_trips_stay_within_the_cell_budget():
    grid = build_grid([line((34.0, -118.2), (40.7, -74.0), step_miles=5)])

    assert 0 < len(grid.corridor_cells) <= MAX_CORRIDOR_CELLS


def test_heatmap_frames_use_the_checkpoint_rules_including_the_load():
    grid = build_grid([line(ORIGIN, DESTINATION)])
    first_hour = datetime(2026, 12, 10, 14, tzinfo=UTC)

    def conditions(place, moment):
        return weather(wind=47) if moment == first_hour + timedelta(hours=3) else CALM

    heatmap = hourly_levels(grid, conditions, first_hour, load_lb=36_000)

    assert len(heatmap.levels) == HOURS
    inside = [i for i, keep in enumerate(grid.inside) if keep]
    outside = [i for i, keep in enumerate(grid.inside) if not keep]
    assert {heatmap.levels[3][i] for i in inside} == {RiskLevel.NO_TRAVEL}
    assert {heatmap.levels[2][i] for i in inside} == {RiskLevel.LOW}
    assert all(heatmap.levels[3][i] is None for i in outside)

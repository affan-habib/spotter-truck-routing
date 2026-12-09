import random
from datetime import UTC, datetime

import pytest

from planning.domain.geo import (
    PointIndex,
    flat_miles,
    haversine_miles,
    interpolate_value,
    lat_from_mercator_y,
    mercator_y,
    route_geometry,
    sample_points,
    simplify,
)
from planning.domain.sampling import checkpoint_miles, place_checkpoints
from planning.tests.fakes import line


def test_haversine_matches_a_known_distance():
    # Denver to Chicago is about 920 miles in a straight line.
    assert haversine_miles((39.7392, -104.9903), (41.8781, -87.6298)) == pytest.approx(920, abs=5)


def test_route_time_is_interpolated_by_distance_between_known_points():
    points = [(0.0, 0.0), (0.0, 0.5), (0.0, 1.0), (0.0, 2.0)]

    geometry = route_geometry(points, {0: 0, 2: 3600, 3: 4000})

    # The first two segments are equally long, so the middle point is reached halfway.
    assert geometry.cumulative_seconds == pytest.approx((0, 1800, 3600, 4000))


def test_route_time_needs_both_ends():
    with pytest.raises(ValueError):
        route_geometry([(0.0, 0.0), (0.0, 1.0)], {0: 0})


def test_interpolation_stays_within_the_route():
    cumulative, values = [0, 10, 20], [0, 100, 300]

    assert interpolate_value(cumulative, values, -5) == 0
    assert interpolate_value(cumulative, values, 15) == 200
    assert interpolate_value(cumulative, values, 25) == 300


def test_simplify_keeps_the_ends_and_the_corners():
    straight = [(0.0, i / 100) for i in range(101)]
    corner = [(0.0, 0.0), (0.0, 0.5), (0.0, 1.0), (0.5, 1.0), (1.0, 1.0)]

    assert simplify(straight, 0.001) == [straight[0], straight[-1]]
    assert simplify(corner, 0.001) == [(0.0, 0.0), (0.0, 1.0), (1.0, 1.0)]


def test_point_index_agrees_with_comparing_every_pair():
    rng = random.Random(7)
    points = [(rng.uniform(25, 49), rng.uniform(-124, -67)) for _ in range(400)]
    queries = [(rng.uniform(25, 49), rng.uniform(-124, -67)) for _ in range(400)]
    index = PointIndex(points, 40)

    answers = [index.has_point_near(q) for q in queries]

    assert answers == [any(flat_miles(q, p) <= 40 for p in points) for q in queries]
    assert any(answers) and not all(answers)


def test_mercator_round_trip():
    for lat in (-60.0, 0.0, 25.5, 49.0):
        assert lat_from_mercator_y(mercator_y(lat)) == pytest.approx(lat)


def test_sample_points_include_both_ends():
    route = line((40.0, -100.0), (40.0, -99.0))

    samples = sample_points(route, 5)

    assert samples[0] == route.points[0]
    assert samples[-1] == pytest.approx(route.points[-1])
    assert len(samples) == 12  # 53 miles in steps of at most 5 miles


def test_checkpoints_every_interval_and_at_the_destination():
    assert checkpoint_miles(100.0, 25) == [0, 25, 50, 75, 100.0]
    assert checkpoint_miles(101.3, 25) == [0, 25, 50, 75, 100, 101.3]
    # A regular checkpoint less than half a mile from the destination is dropped.
    assert checkpoint_miles(100.3, 25) == [0, 25, 50, 75, 100.3]
    assert checkpoint_miles(0.3, 10) == [0, 0.3]
    with pytest.raises(ValueError):
        checkpoint_miles(10, 0)


def test_etas_follow_the_routes_own_speeds():
    points = [(40.0, -100.0), (40.0, -99.5), (40.0, -99.0)]
    half = haversine_miles(points[0], points[1])
    slow, fast = half / 30 * 3600, half / 60 * 3600  # 30 mph, then 60 mph
    geometry = route_geometry(points, {0: 0, 1: slow, 2: slow + fast})
    departure = datetime(2026, 12, 10, 14, tzinfo=UTC)

    samples = place_checkpoints(geometry, half / 2, departure)

    elapsed = [(s.eta - departure).total_seconds() for s in samples]
    assert elapsed == pytest.approx([0, slow / 2, slow, slow + fast / 2, slow + fast])
    assert samples[2].position == pytest.approx(points[1])

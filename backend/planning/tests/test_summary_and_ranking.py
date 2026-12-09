"""Route summaries and the recommendation (ADR-0007)."""

from datetime import UTC, datetime

import pytest

from planning.domain.models import Checkpoint, PlannedRoute, RiskLevel, RouteGeometry
from planning.domain.ranking import rank_routes, recommendation_reason
from planning.domain.summary import summarize
from planning.tests.fakes import CALM

L = RiskLevel
DEPARTURE = datetime(2026, 12, 10, 14, tzinfo=UTC)


def checkpoints(*stops: tuple[float, RiskLevel]) -> list[Checkpoint]:
    return [
        Checkpoint(i, mile, (40.0, -100.0), DEPARTURE, CALM, level, ())
        for i, (mile, level) in enumerate(stops)
    ]


def route(letter: str, *stops: tuple[float, RiskLevel], minutes: float = 600) -> PlannedRoute:
    cps = checkpoints(*stops)
    geometry = RouteGeometry(
        points=((40.0, -100.0), (40.0, -99.0)),
        cumulative_miles=(0.0, stops[-1][0]),
        cumulative_seconds=(0.0, minutes * 60),
    )
    return PlannedRoute(letter.lower(), f"Route {letter}", geometry, tuple(cps), summarize(cps))


def test_each_stretch_takes_the_worse_level_of_its_ends():
    summary = summarize(checkpoints((0, L.LOW), (25, L.SEVERE), (50, L.LOW), (75, L.LOW)))

    assert summary.miles_by_level == {
        L.LOW: 25,
        L.MODERATE: 0,
        L.HIGH: 0,
        L.SEVERE: 50,
        L.NO_TRAVEL: 0,
    }
    assert summary.average_risk == pytest.approx(2.0)  # (50 × 3 + 25 × 0) / 75
    assert summary.worst_level is L.SEVERE


def test_average_risk_is_weighted_by_miles():
    summary = summarize(checkpoints((0, L.MODERATE), (10, L.LOW), (40, L.LOW)))

    assert summary.average_risk == pytest.approx(10 / 40)


def test_a_single_checkpoint_route_averages_its_own_level():
    summary = summarize(checkpoints((0, L.HIGH)))

    assert summary.average_risk == 2
    assert summary.worst_level is L.HIGH


@pytest.mark.parametrize(
    ("a", "b", "reason"),
    [
        (
            route("A", (0, L.LOW), (10, L.NO_TRAVEL), (100, L.LOW)),
            route("B", (0, L.SEVERE), (100, L.SEVERE)),
            "fewest No Travel miles",
        ),
        (
            route("A", (0, L.LOW), (25, L.SEVERE), (100, L.LOW)),
            route("B", (0, L.HIGH), (100, L.HIGH)),
            "fewest Severe miles",
        ),
        (
            route("A", (0, L.HIGH), (50, L.LOW), (100, L.LOW)),
            route("B", (0, L.HIGH), (25, L.LOW), (100, L.LOW)),
            "fewest High miles",
        ),
        (
            route("A", (0, L.MODERATE), (50, L.LOW), (100, L.LOW)),
            route("B", (0, L.MODERATE), (25, L.LOW), (100, L.LOW)),
            "lowest average risk",
        ),
        (
            route("A", (0, L.LOW), (100, L.LOW), minutes=600),
            route("B", (0, L.LOW), (100, L.LOW), minutes=590),
            "shortest travel time",
        ),
    ],
)
def test_each_criterion_can_decide_alone(a, b, reason):
    best, runner_up = rank_routes([a, b])

    assert best is b
    assert recommendation_reason(best, runner_up) == (
        f"Route B is recommended: {reason} (compared with Route A)."
    )


def test_differences_the_driver_cannot_see_do_not_decide():
    # 10.04 and 10.0 Severe miles both show as 10.0; 30 seconds is less than a minute.
    a = route("A", (0, L.SEVERE), (10.04, L.LOW), (60.04, L.LOW), minutes=600)
    b = route("B", (0, L.SEVERE), (10.0, L.LOW), (60.0, L.LOW), minutes=600.5)

    ranked = rank_routes([a, b])

    assert ranked == [a, b]
    assert recommendation_reason(*ranked) == (
        "Route A is recommended; it ties with Route B on every criterion."
    )


def test_a_full_tie_keeps_the_original_order():
    a = route("A", (0, L.LOW), (100, L.LOW))
    b = route("B", (0, L.LOW), (100, L.LOW))

    assert rank_routes([b, a]) == [b, a]
    assert rank_routes([a, b]) == [a, b]


def test_a_single_route_is_explained():
    only = route("A", (0, L.LOW), (100, L.LOW))

    assert recommendation_reason(only, None) == "Route A is the only route."

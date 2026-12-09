"""
Route ranking and the recommendation's explanation (ADR-0007).

Routes are compared on the values the UI shows: miles to 0.1 mile, average risk to two decimal
places and travel time in whole minutes. A difference the driver cannot see never decides.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass

from .models import PlannedRoute, RiskLevel


@dataclass(frozen=True)
class Criterion:
    reason: str
    key: Callable[[PlannedRoute], float]


def _miles_at(level: RiskLevel) -> Callable[[PlannedRoute], float]:
    return lambda route: round(route.summary.miles_by_level[level], 1)


CRITERIA: tuple[Criterion, ...] = (
    # Not in the brief's list, but a route with No Travel miles must never beat one without.
    Criterion("fewest No Travel miles", _miles_at(RiskLevel.NO_TRAVEL)),
    Criterion("fewest Severe miles", _miles_at(RiskLevel.SEVERE)),
    Criterion("fewest High miles", _miles_at(RiskLevel.HIGH)),
    Criterion("lowest average risk", lambda route: round(route.summary.average_risk, 2)),
    Criterion("shortest travel time", lambda route: round(route.duration_seconds / 60)),
)


def rank_routes(routes: Sequence[PlannedRoute]) -> list[PlannedRoute]:
    """Best route first. Full ties keep their original order (Route A before Route B)."""
    return sorted(routes, key=lambda route: tuple(c.key(route) for c in CRITERIA))


def recommendation_reason(best: PlannedRoute, runner_up: PlannedRoute | None) -> str:
    if runner_up is None:
        return f"{best.name} is the only route."
    for criterion in CRITERIA:
        if criterion.key(best) != criterion.key(runner_up):
            return (
                f"{best.name} is recommended: {criterion.reason} (compared with {runner_up.name})."
            )
    return f"{best.name} is recommended; it ties with {runner_up.name} on every criterion."

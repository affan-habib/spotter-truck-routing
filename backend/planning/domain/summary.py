"""Route summaries: miles at each risk level, the average risk and the worst level (ADR-0007)."""

from __future__ import annotations

from collections.abc import Sequence
from itertools import pairwise

from .models import Checkpoint, RiskLevel, RouteSummary


def summarize(checkpoints: Sequence[Checkpoint]) -> RouteSummary:
    """
    Each stretch between two consecutive checkpoints takes the worse level of its two ends.
    The average risk is the mean level weighted by the miles of each stretch.
    """
    if not checkpoints:
        raise ValueError("A route summary needs at least one checkpoint.")

    miles_by_level = {level: 0.0 for level in RiskLevel}
    for start, end in pairwise(checkpoints):
        miles_by_level[max(start.level, end.level)] += end.mile - start.mile

    total = sum(miles_by_level.values())
    worst = max(checkpoint.level for checkpoint in checkpoints)
    average = (
        sum(level * miles for level, miles in miles_by_level.items()) / total
        if total > 0
        else float(worst)
    )
    return RouteSummary(miles_by_level=miles_by_level, average_risk=average, worst_level=worst)

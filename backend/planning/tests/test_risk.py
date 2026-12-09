"""Risk rules from the brief, tested at every boundary (ADR-0006)."""

import pytest

from planning.domain.models import RiskLevel as Level
from planning.domain.risk import classify, rain_level, snow_level, wind_level
from planning.tests.fakes import weather


@pytest.mark.parametrize(
    ("mph", "expected"),
    [
        (0, Level.LOW),
        (24.9, Level.LOW),
        (25, Level.MODERATE),
        (34.9, Level.MODERATE),
        (35, Level.HIGH),
        (44.9, Level.HIGH),
        (45, Level.SEVERE),
        (54.9, Level.SEVERE),
        (55, Level.NO_TRAVEL),
        (90, Level.NO_TRAVEL),
    ],
)
def test_wind_bands(mph, expected):
    assert wind_level(mph) is expected


@pytest.mark.parametrize(
    ("in_hr", "expected"),
    [
        (0, Level.LOW),
        (0.099, Level.LOW),
        (0.10, Level.MODERATE),
        (0.249, Level.MODERATE),
        (0.25, Level.HIGH),
        (0.499, Level.HIGH),
        (0.50, Level.SEVERE),
        (1.00, Level.SEVERE),
        (1.01, Level.NO_TRAVEL),
    ],
)
def test_rain_bands(in_hr, expected):
    assert rain_level(in_hr) is expected


@pytest.mark.parametrize(
    ("in_hr", "expected"),
    [
        (0, Level.LOW),
        (0.49, Level.LOW),
        (0.5, Level.MODERATE),
        (0.99, Level.MODERATE),
        (1.0, Level.HIGH),
        (2.0, Level.SEVERE),
        (3.0, Level.SEVERE),
        (3.01, Level.NO_TRAVEL),
    ],
)
def test_snow_bands(in_hr, expected):
    assert snow_level(in_hr) is expected


@pytest.mark.parametrize(
    ("mph", "load_lb", "expected"),
    [
        # 45 to < 55 mph with more than 30,000 lb is No Travel.
        (47, 30_000, Level.SEVERE),
        (47, 30_001, Level.NO_TRAVEL),
        (45, 30_001, Level.NO_TRAVEL),
        (54.9, 80_000, Level.NO_TRAVEL),
        # 35 to < 45 mph with more than 40,000 lb is Severe.
        (40, 40_000, Level.HIGH),
        (40, 40_001, Level.SEVERE),
        (35, 40_001, Level.SEVERE),
        (44.9, 40_001, Level.SEVERE),
        # Below 35 mph the load does not matter; from 55 mph nothing travels.
        (34.9, 80_000, Level.MODERATE),
        (24.9, 80_000, Level.LOW),
        (55, 1, Level.NO_TRAVEL),
    ],
)
def test_load_rules(mph, load_lb, expected):
    level, _ = classify(weather(wind=mph), load_lb)
    assert level is expected


def test_the_worst_condition_decides_and_each_condition_gives_a_reason():
    level, reasons = classify(weather(wind=30, rain=0.3, snow=2.5), 10_000)

    assert level is Level.SEVERE
    assert reasons == (
        "Wind 30 mph: Moderate",
        "Rain 0.3 in/hr: High",
        "Snow 2.5 in/hr: Severe",
    )


def test_a_load_rule_reason_names_the_load():
    assert classify(weather(wind=47), 36_000) == (
        Level.NO_TRAVEL,
        ("Wind 47 mph with a 36,000 lb load: No Travel",),
    )


def test_calm_weather_is_low_with_no_reasons():
    assert classify(weather(wind=10), 80_000) == (Level.LOW, ())

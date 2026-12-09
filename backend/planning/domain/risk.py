"""
Risk classification from the brief (ADR-0006).

A value equal to a shared boundary takes the higher level. The brief writes the top rain and
snow edges as "> 1.00" and "> 3.0", so No Travel starts strictly above them.
"""

from __future__ import annotations

from .models import RiskLevel, Weather

_RISING = (RiskLevel.MODERATE, RiskLevel.HIGH, RiskLevel.SEVERE, RiskLevel.NO_TRAVEL)

# Lowest value of Moderate, High, Severe and No Travel.
WIND_MPH_BOUNDS = (25.0, 35.0, 45.0, 55.0)
# Lowest value of Moderate, High and Severe. No Travel is strictly above the *_ABOVE value.
RAIN_IN_HR_BOUNDS = (0.10, 0.25, 0.50)
RAIN_NO_TRAVEL_ABOVE = 1.00
SNOW_IN_HR_BOUNDS = (0.5, 1.0, 2.0)
SNOW_NO_TRAVEL_ABOVE = 3.0

# Load rules use strict "greater than", as written in the brief.
NO_TRAVEL_LOAD_ABOVE_LB = 30_000  # with wind in the Severe band (45 to < 55 mph)
SEVERE_LOAD_ABOVE_LB = 40_000  # with wind in the High band (35 to < 45 mph)


def wind_level(mph: float) -> RiskLevel:
    return _level(mph, WIND_MPH_BOUNDS)


def rain_level(in_hr: float) -> RiskLevel:
    return RiskLevel.NO_TRAVEL if in_hr > RAIN_NO_TRAVEL_ABOVE else _level(in_hr, RAIN_IN_HR_BOUNDS)


def snow_level(in_hr: float) -> RiskLevel:
    return RiskLevel.NO_TRAVEL if in_hr > SNOW_NO_TRAVEL_ABOVE else _level(in_hr, SNOW_IN_HR_BOUNDS)


def load_level(wind: RiskLevel, load_lb: int) -> RiskLevel:
    """The level the load rules raise a wind level to, or Low when they do not apply."""
    if wind is RiskLevel.SEVERE and load_lb > NO_TRAVEL_LOAD_ABOVE_LB:
        return RiskLevel.NO_TRAVEL
    if wind is RiskLevel.HIGH and load_lb > SEVERE_LOAD_ABOVE_LB:
        return RiskLevel.SEVERE
    return RiskLevel.LOW


def classify(weather: Weather, load_lb: int) -> tuple[RiskLevel, tuple[str, ...]]:
    """
    The highest level from wind, rain, snow and the load rules, with one reason for each
    condition above Low.
    """
    levels = [RiskLevel.LOW]
    reasons: list[str] = []

    wind = wind_level(weather.wind_mph)
    loaded = load_level(wind, load_lb)
    if loaded > wind:
        levels.append(loaded)
        reasons.append(
            f"Wind {_number(weather.wind_mph)} mph with a {load_lb:,} lb load: {loaded.label}"
        )
    elif wind > RiskLevel.LOW:
        levels.append(wind)
        reasons.append(f"Wind {_number(weather.wind_mph)} mph: {wind.label}")

    for name, value, level in (
        ("Rain", weather.rain_in_hr, rain_level(weather.rain_in_hr)),
        ("Snow", weather.snow_in_hr, snow_level(weather.snow_in_hr)),
    ):
        if level > RiskLevel.LOW:
            levels.append(level)
            reasons.append(f"{name} {_number(value)} in/hr: {level.label}")

    return max(levels), tuple(reasons)


def _level(value: float, bounds: tuple[float, ...]) -> RiskLevel:
    level = RiskLevel.LOW
    for bound, next_level in zip(bounds, _RISING, strict=False):
        if value >= bound:
            level = next_level
    return level


def _number(value: float) -> str:
    """47 → "47", 0.25 → "0.25", 0.125 → "0.125"."""
    return f"{value:.3f}".rstrip("0").rstrip(".")

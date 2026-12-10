"""The planner end to end, with in-memory providers."""

from datetime import UTC, date, datetime, timedelta

import pytest

from planning.domain.models import RiskLevel
from planning.providers.base import NoRouteFound, PlaceNotFound, ProviderBusy, ProviderError
from planning.services.planner import (
    FORECAST_STEP_DEG,
    MAX_CHECKPOINT_LOCATIONS,
    Planner,
    PlanRequest,
    SamePlace,
    checkpoint_forecast_step,
    forecast_days,
)
from planning.tests.fakes import CALM, FakeGeocoder, FakeRouter, FakeWeather, line, weather

PLACES = {"Origin": (40.0, -100.0), "Destination": (40.0, -96.0)}
STRAIGHT = line((40.0, -100.0), (40.0, -96.0))
NORTH = line((40.0, -100.0), (40.8, -98.0), (40.0, -96.0))
SOUTH = line((40.0, -100.0), (39.2, -98.0), (40.0, -96.0))
DEPARTURE = datetime(2026, 12, 10, 14, 30, tzinfo=UTC)


def request(**changes) -> PlanRequest:
    values = {
        "origin": "Origin",
        "destination": "Destination",
        "departure": DEPARTURE,
        "load_lb": 20_000,
        "interval_miles": 25,
    } | changes
    return PlanRequest(**values)


def planner(router=None, weather_provider=None, places=PLACES) -> Planner:
    return Planner(
        FakeGeocoder(places),
        router or FakeRouter([STRAIGHT, NORTH, SOUTH]),
        weather_provider or FakeWeather(),
        tare_weight_lb=35_000,
    )


def test_the_safest_route_is_recommended_and_explained():
    # 47 mph wind north of latitude 40.5: Severe on the northern route for a 20,000 lb load.
    def storm(place, moment):
        return weather(wind=47) if place[0] >= 40.5 else CALM

    plan = planner(weather_provider=FakeWeather(storm)).plan(request())

    assert [route.name for route in plan.routes] == ["Route A", "Route B", "Route C"]
    assert plan.ranked_ids == ("a", "c", "b")
    assert plan.recommendation_reason == (
        "Route A is recommended: shortest travel time (compared with Route C)."
    )
    north = plan.routes[1]
    assert north.summary.worst_level is RiskLevel.SEVERE
    assert north.summary.miles_by_level[RiskLevel.SEVERE] > 0
    assert [s.role for s in plan.data_sources] == ["routing", "geocoding", "weather"]
    assert plan.notices == ()


def test_checkpoints_use_the_forecast_for_their_own_arrival_hour():
    storm_starts = DEPARTURE + timedelta(hours=2)

    def later_storm(place, moment):
        # A storm everywhere from the hour that contains `storm_starts`.
        return weather(wind=47) if moment >= storm_starts.replace(minute=0) else CALM

    plan = planner(weather_provider=FakeWeather(later_storm)).plan(request())

    for checkpoint in plan.routes[0].checkpoints:
        expected = (
            RiskLevel.SEVERE if checkpoint.eta >= storm_starts.replace(minute=0) else RiskLevel.LOW
        )
        assert checkpoint.level is expected, checkpoint
    assert {c.level for c in plan.routes[0].checkpoints} == {RiskLevel.LOW, RiskLevel.SEVERE}


def test_the_router_gets_the_gross_weight_and_departure():
    router = FakeRouter([STRAIGHT, NORTH, SOUTH])

    planner(router=router).plan(request(load_lb=36_000))

    assert router.calls[0]["gross_weight_lb"] == 71_000
    assert router.calls[0]["departure"] == DEPARTURE
    assert router.calls[0]["alternatives"] == 2


def test_via_points_fill_in_missing_routes_and_skip_failures():
    router = FakeRouter(
        [STRAIGHT],
        via_results=[NoRouteFound(), NORTH, ProviderError("Test router", "HTTP 500"), SOUTH],
    )

    plan = planner(router=router).plan(request())

    assert [route.geometry for route in plan.routes] == [STRAIGHT, NORTH, SOUTH]
    vias = [call["via"] for call in router.calls[1:]]
    assert len(vias) == 4
    assert vias[0][0] > 40 > vias[1][0]  # left of travel (north) first, then right
    assert plan.notices == ()


def test_copies_and_much_slower_routes_are_not_kept():
    slow = line((40.0, -100.0), (41.5, -98.0), (40.0, -96.0), mph=35)
    router = FakeRouter([STRAIGHT, STRAIGHT, slow], via_results=[NORTH, SOUTH])

    plan = planner(router=router).plan(request())

    assert [route.geometry for route in plan.routes] == [STRAIGHT, NORTH, SOUTH]


def test_fewer_than_three_routes_come_with_a_notice():
    plan = planner(router=FakeRouter([STRAIGHT])).plan(request())

    assert len(plan.routes) == 1
    assert plan.notices == ("Only one route could be found between these places.",)
    assert plan.recommendation_reason == "Route A is the only route."


def test_a_busy_router_stops_the_search_for_more_routes():
    router = FakeRouter([STRAIGHT], via_results=[NORTH, ProviderBusy("Test router"), SOUTH])

    plan = planner(router=router).plan(request())

    assert len(router.calls) == 3
    assert plan.notices == ("Only 2 distinct routes could be found between these places.",)


def test_router_notices_come_first():
    router = FakeRouter([STRAIGHT, NORTH, SOUTH])
    router.notice = "Development mode."

    assert planner(router=router).plan(request()).notices == ("Development mode.",)


def test_routes_are_still_ranked_when_none_is_safe():
    # The UI warns when every route has No Travel miles; the plan still ranks them.
    plan = planner(weather_provider=FakeWeather(lambda place, moment: weather(wind=60))).plan(
        request()
    )

    assert {route.summary.worst_level for route in plan.routes} == {RiskLevel.NO_TRAVEL}
    assert plan.ranked_ids[0] == "a"  # equal risk everywhere, so the fastest route wins
    assert plan.notices == ()


def test_unknown_and_identical_places_are_rejected():
    with pytest.raises(PlaceNotFound):
        planner().plan(request(origin="Nowhere"))

    same = {"Origin": (40.0, -100.0), "Destination": (40.001, -100.001)}
    with pytest.raises(SamePlace):
        planner(places=same).plan(request())


def test_a_plan_survives_a_failed_time_zone_lookup():
    provider = FakeWeather()
    assert planner(weather_provider=provider).plan(request()).time_zone == "America/Denver"

    provider.zone = ProviderError("Open-Meteo", "HTTP 500")
    assert planner(weather_provider=provider).plan(request()).time_zone is None


def test_forecasts_cover_every_arrival_and_the_48_hour_heatmap():
    provider = FakeWeather()

    plan = planner(weather_provider=provider).plan(request())

    (locations, first_day, last_day), *_ = provider.calls
    assert (first_day, last_day) == (date(2026, 12, 10), date(2026, 12, 12))
    assert len(plan.heatmap.levels) == 49
    assert len(locations) == len(set(locations))


@pytest.mark.parametrize(
    ("departure", "trip_hours", "days"),
    [
        # The heatmap's last hour starts at 14:00 two days later and ends at 15:00.
        (datetime(2026, 12, 10, 14, 30, tzinfo=UTC), 4, (date(2026, 12, 10), date(2026, 12, 12))),
        # From 23:00 the last heatmap hour ends at midnight, so the next day is needed.
        (datetime(2026, 12, 10, 23, 30, tzinfo=UTC), 4, (date(2026, 12, 10), date(2026, 12, 13))),
        # A trip longer than 48 hours sets the end.
        (datetime(2026, 12, 10, 14, 30, tzinfo=UTC), 60, (date(2026, 12, 10), date(2026, 12, 13))),
    ],
)
def test_forecast_days(departure, trip_hours, days):
    assert forecast_days(departure, trip_hours * 3600) == days


def test_forecast_locations_are_rounded_and_capped():
    near = [(40.0, -100.0), (40.01, -100.01), (40.02, -99.99)]
    spread = [(40.0, -100.0 + i * 0.1) for i in range(400)]

    assert checkpoint_forecast_step(near) == FORECAST_STEP_DEG
    step = checkpoint_forecast_step(spread)
    assert step > FORECAST_STEP_DEG
    assert len({(round(lat / step), round(lng / step)) for lat, lng in spread}) <= (
        MAX_CHECKPOINT_LOCATIONS
    )


def test_long_trips_ask_for_a_bounded_number_of_forecasts():
    long_routes = [
        line((34.0, -118.2), (40.7, -74.0), step_miles=5),
        line((34.0, -118.2), (38.0, -100.0), (40.7, -74.0), step_miles=5),
        line((34.0, -118.2), (32.0, -97.0), (40.7, -74.0), step_miles=5),
    ]
    provider = FakeWeather()
    places = {"Origin": (34.0, -118.2), "Destination": (40.7, -74.0)}

    planner(FakeRouter(long_routes), provider, places).plan(request(interval_miles=10))

    (locations, _, _), *_ = provider.calls
    assert len(locations) <= MAX_CHECKPOINT_LOCATIONS + 200

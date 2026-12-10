"""`POST /api/routes/plan/` and `GET /api/health/` over HTTP."""

from datetime import UTC, datetime, timedelta

import pytest
from django.core.cache import cache
from rest_framework.throttling import ScopedRateThrottle

from planning.api import views
from planning.providers.base import (
    NoRouteFound,
    OutsideCoverage,
    PlaceNotFound,
    ProviderBusy,
    ProviderError,
)
from planning.services.planner import Planner
from planning.tests.fakes import FakeGeocoder, FakeRouter, FakeWeather, line

URL = "/api/routes/plan/"


@pytest.fixture(autouse=True)
def clear_cache():
    cache.clear()  # the throttle keeps its history in the cache
    yield
    cache.clear()


@pytest.fixture
def planner(monkeypatch):
    places = {"Denver, CO": (40.0, -100.0), "Chicago, IL": (40.0, -96.0)}
    routes = [
        line((40.0, -100.0), (40.0, -96.0)),
        line((40.0, -100.0), (40.8, -98.0), (40.0, -96.0)),
        line((40.0, -100.0), (39.2, -98.0), (40.0, -96.0)),
    ]
    instance = Planner(
        FakeGeocoder(places), FakeRouter(routes), FakeWeather(), tare_weight_lb=35_000
    )
    monkeypatch.setattr(views, "get_planner", lambda: instance)
    return instance


def trip(**changes):
    departure = datetime.now(UTC).replace(microsecond=0) + timedelta(hours=1)
    return {
        "origin": "Denver, CO",
        "destination": "Chicago, IL",
        "departure_time": departure.isoformat().replace("+00:00", "Z"),
        "load_weight_lb": 36_000,
        "sample_interval_miles": 25,
    } | changes


def post(client, body):
    return client.post(URL, body, content_type="application/json")


def test_a_plan_matches_the_frontend_contract(client, planner):
    response = post(client, trip())

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {
        "origin",
        "destination",
        "departure_time",
        "time_zone",
        "load_weight_lb",
        "sample_interval_miles",
        "routes",
        "recommended_route_id",
        "recommendation_reason",
        "heatmap",
        "data_sources",
        "notices",
    }
    assert body["origin"] == {"name": "Denver, CO", "lat": 40.0, "lng": -100.0}
    assert body["departure_time"].endswith("Z")
    assert body["time_zone"] == "America/Denver"

    routes = body["routes"]
    assert [r["id"] for r in routes] == ["a", "b", "c"]
    assert sorted(r["rank"] for r in routes) == [1, 2, 3]
    assert body["recommended_route_id"] == next(r["id"] for r in routes if r["rank"] == 1)
    route = routes[0]
    assert set(route) == {
        "id",
        "name",
        "distance_miles",
        "duration_minutes",
        "geometry",
        "checkpoints",
        "summary",
        "rank",
    }
    assert set(route["summary"]) == {"miles_by_level", "average_risk", "worst_level"}
    assert set(route["summary"]["miles_by_level"]) == {
        "low",
        "moderate",
        "high",
        "severe",
        "no_travel",
    }
    assert all(len(point) == 2 for point in route["geometry"])

    checkpoint = route["checkpoints"][0]
    assert set(checkpoint) == {
        "index",
        "lat",
        "lng",
        "mile",
        "eta",
        "weather",
        "risk_level",
        "risk_reasons",
    }
    assert set(checkpoint["weather"]) == {
        "wind_mph",
        "wind_from_degrees",
        "rain_in_hr",
        "snow_in_hr",
        "temperature_f",
        "summary",
    }
    assert checkpoint["mile"] == 0 and checkpoint["eta"].endswith("Z")
    assert route["checkpoints"][-1]["mile"] == route["distance_miles"]

    heatmap = body["heatmap"]
    assert set(heatmap) == {"bounds", "rows", "cols", "hours", "levels"}
    assert heatmap["hours"] == len(heatmap["levels"]) == 49
    assert all(len(frame) == heatmap["rows"] * heatmap["cols"] for frame in heatmap["levels"])
    assert {v for frame in heatmap["levels"] for v in frame} <= {None, 0, 1, 2, 3, 4}
    assert [s["role"] for s in body["data_sources"]] == ["routing", "geocoding", "weather"]


@pytest.mark.parametrize(
    ("changes", "field", "message"),
    [
        ({"origin": " "}, "origin", "Enter the origin."),
        ({"origin": "D"}, "origin", "Enter at least 2 characters for the origin."),
        (
            {"destination": "denver, co"},
            "destination",
            "Choose a destination that is different from the origin.",
        ),
        (
            {"departure_time": "2030-01-01T14:00:00"},
            "departure_time",
            "Include a time zone in the departure time, for example 2026-12-10T14:00:00Z.",
        ),
        (
            {"departure_time": "tomorrow"},
            "departure_time",
            "Enter the departure time as an ISO 8601 date and time, "
            "for example 2026-12-10T14:00:00Z.",
        ),
        (
            {"departure_time": (datetime.now(UTC) - timedelta(hours=2)).isoformat()},
            "departure_time",
            "Choose a departure time no more than an hour in the past.",
        ),
        (
            {"departure_time": (datetime.now(UTC) + timedelta(days=8)).isoformat()},
            "departure_time",
            "Choose a departure time within the next 7 days.",
        ),
        ({"load_weight_lb": 0}, "load_weight_lb", "Enter a load weight between 1 and 80,000 lb."),
        (
            {"load_weight_lb": 80_001},
            "load_weight_lb",
            "Enter a load weight between 1 and 80,000 lb.",
        ),
        (
            {"load_weight_lb": 1.5},
            "load_weight_lb",
            "Enter the load weight as a whole number of pounds.",
        ),
        (
            {"sample_interval_miles": 30},
            "sample_interval_miles",
            "Choose a sampling interval of 10, 25 or 50 miles.",
        ),
    ],
)
def test_invalid_trips_are_explained(client, planner, changes, field, message):
    response = post(client, trip(**changes))

    assert response.status_code == 400
    body = response.json()
    assert body["errors"][field] == [message]
    assert body["detail"] == message


def test_every_missing_field_is_listed(client, planner):
    response = post(client, {})

    assert response.status_code == 400
    assert set(response.json()["errors"]) == {
        "origin",
        "destination",
        "departure_time",
        "load_weight_lb",
        "sample_interval_miles",
    }


@pytest.mark.parametrize(
    ("error", "status"),
    [
        (PlaceNotFound("Atlantis"), 422),
        (NoRouteFound(), 422),
        (ProviderError("Open-Meteo", "HTTP 500 after one retry"), 502),
        (ProviderBusy("Open-Meteo"), 503),
    ],
)
def test_planning_failures_have_readable_messages(client, monkeypatch, error, status):
    class Failing:
        def plan(self, request):
            raise error

    monkeypatch.setattr(views, "get_planner", lambda: Failing())

    response = post(client, trip())

    assert response.status_code == status
    assert response.json() == {"detail": error.message}


def test_unexpected_failures_still_answer_in_json(client, monkeypatch):
    class Broken:
        def plan(self, request):
            raise RuntimeError("bug")

    monkeypatch.setattr(views, "get_planner", lambda: Broken())

    response = post(client, trip())

    assert response.status_code == 500
    assert response.json() == {"detail": "Something went wrong while planning the trip. Try again."}


def test_plans_are_throttled_per_address(client, planner, monkeypatch):
    monkeypatch.setitem(ScopedRateThrottle.THROTTLE_RATES, "plan", "2/min")

    statuses = [post(client, trip()).status_code for _ in range(3)]
    response = post(client, trip())

    assert statuses == [200, 200, 429]
    assert response.json()["detail"].startswith("Too many plans from this address")
    assert int(response["Retry-After"]) > 0


class FakeSuggester:
    def __init__(self, error=None):
        self.queries = []
        self.error = error

    def suggest(self, query):
        self.queries.append(query)
        if self.error:
            raise self.error
        return ["Dallas, TX"]


def suggest(client, monkeypatch, query, error=None):
    suggester = FakeSuggester(error)
    monkeypatch.setattr(views, "get_suggester", lambda: suggester)
    return client.post(
        "/api/places/suggest/", {"q": query}, content_type="application/json"
    ), suggester


def test_places_are_suggested_from_three_letters(client, monkeypatch):
    response, suggester = suggest(client, monkeypatch, " dal ")
    assert (response.status_code, response.json()) == (200, {"suggestions": ["Dallas, TX"]})
    assert suggester.queries == ["dal"]

    response, suggester = suggest(client, monkeypatch, "da")
    assert (response.status_code, response.json()) == (200, {"suggestions": []})
    assert suggester.queries == []


def test_unusable_suggestion_requests(client, monkeypatch):
    assert suggest(client, monkeypatch, "")[0].status_code == 400
    assert suggest(client, monkeypatch, "x" * 201)[0].status_code == 400
    assert suggest(client, monkeypatch, "dal", ProviderBusy("TomTom"))[0].status_code == 503


def test_suggestions_have_their_own_throttle(client, monkeypatch):
    monkeypatch.setitem(ScopedRateThrottle.THROTTLE_RATES, "suggest", "1/min")

    statuses = [suggest(client, monkeypatch, "dal")[0].status_code for _ in range(2)]

    assert statuses == [200, 429]


class FakeLocator:
    def name_at(self, point):
        if point != (39.7, -105.0):
            raise OutsideCoverage()
        return "Denver, CO"


def test_a_position_is_named(client, monkeypatch):
    monkeypatch.setattr(views, "get_geocoder", FakeLocator)

    def locate(body):
        response = client.post("/api/places/locate/", body, content_type="application/json")
        return response.status_code, response.json()

    assert locate({"lat": 39.7, "lng": -105.0}) == (200, {"name": "Denver, CO"})
    status, body = locate({"lat": 23.8, "lng": 90.4})
    assert status == 422
    assert "United States" in body["detail"]
    assert locate({"lat": 91, "lng": 0})[0] == 400
    assert locate({})[0] == 400


def test_health(client):
    response = client.get("/api/health/")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_only_the_frontend_origin_may_call_the_api(client):
    def preflight(origin):
        return client.options(URL, HTTP_ORIGIN=origin, HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST")

    allowed = preflight("http://localhost:3000")
    refused = preflight("https://example.com")

    assert allowed["access-control-allow-origin"] == "http://localhost:3000"
    assert "access-control-allow-origin" not in refused

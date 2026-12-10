"""Provider adapters, tested against recorded-shape responses with httpx.MockTransport."""

import time as clock
from datetime import UTC, date, datetime, timedelta

import httpx
import pytest
from django.core.cache.backends.locmem import LocMemCache

from planning.providers.base import (
    NoRouteFound,
    OutsideCoverage,
    PlaceNotFound,
    ProviderBusy,
    ProviderError,
)
from planning.providers.cached import (
    CachedGeocoder,
    CachedRouter,
    CachedSuggester,
    CachedWeather,
    DailyBudget,
)
from planning.providers.factory import build_providers
from planning.providers.http import JsonService, Pacer, build_client
from planning.providers.nominatim import NominatimGeocoder
from planning.providers.open_meteo import OpenMeteo
from planning.providers.open_meteo_places import OpenMeteoSuggester
from planning.providers.osrm import OsrmRouter
from planning.providers.tomtom import (
    KG_PER_LB,
    TomTomGeocoder,
    TomTomRouter,
    TomTomSuggester,
)
from planning.tests.fakes import FakeGeocoder, FakeRouter, FakeWeather, line

USER_AGENT = "weather-aware-truck-routing/test"
START = datetime(2026, 12, 10, tzinfo=UTC)
DEPARTURE = datetime(2030, 1, 1, 14, tzinfo=UTC)
DALLAS = {"lat": 32.78, "lon": -96.8}


class Recorder:
    """A MockTransport handler that records requests and replies with queued responses."""

    def __init__(self, *responses: httpx.Response | Exception) -> None:
        self.responses = list(responses)
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        response = self.responses.pop(0) if len(self.responses) > 1 else self.responses[0]
        if isinstance(response, Exception):
            raise response
        return response


def service(handler, name: str = "Test service") -> JsonService:
    client = build_client(USER_AGENT, httpx.MockTransport(handler))
    return JsonService(client, name, retry_delay=0)


def forecast(hours: int = 4, **columns) -> dict:
    times = [int((START + timedelta(hours=h)).timestamp()) for h in range(hours)]
    hourly = {
        "time": times,
        "wind_speed_10m": [5.0] * hours,
        "wind_direction_10m": [270] * hours,
        "rain": [0.0] * hours,
        "showers": [0.0] * hours,
        "snowfall": [0.0] * hours,
        "temperature_2m": [40.0] * hours,
        "weather_code": [0] * hours,
    }
    hourly.update(columns)
    return {"latitude": 40.0, "longitude": -100.0, "hourly": hourly}


# ---------- Open-Meteo ----------


def test_open_meteo_asks_for_the_briefs_units_for_every_location():
    recorder = Recorder(httpx.Response(200, json=[forecast(), forecast()]))

    series = OpenMeteo(service(recorder)).hourly(
        [(39.75, -105.0), (41.0, -87.65)], date(2026, 12, 10), date(2026, 12, 12)
    )

    params = recorder.requests[0].url.params
    assert params["latitude"] == "39.7500,41.0000"
    assert params["longitude"] == "-105.0000,-87.6500"
    assert params["hourly"] == (
        "wind_speed_10m,wind_direction_10m,rain,showers,snowfall,temperature_2m,weather_code"
    )
    assert (params["wind_speed_unit"], params["precipitation_unit"]) == ("mph", "inch")
    assert (params["temperature_unit"], params["timezone"]) == ("fahrenheit", "GMT")
    assert (params["start_date"], params["end_date"]) == ("2026-12-10", "2026-12-12")
    assert recorder.requests[0].headers["User-Agent"] == USER_AGENT
    assert len(series) == 2
    assert series[0].start == START


def test_open_meteo_names_the_time_zone_of_a_place():
    recorder = Recorder(httpx.Response(200, json={"timezone": "America/Denver"}))

    assert OpenMeteo(service(recorder)).time_zone((39.7392, -104.9903)) == "America/Denver"

    params = recorder.requests[0].url.params
    assert (params["latitude"], params["longitude"]) == ("39.7392", "-104.9903")
    assert params["timezone"] == "auto"


def test_a_slow_time_zone_lookup_is_given_up_quickly_and_not_retried():
    recorder = Recorder(httpx.ReadTimeout("slow"))

    with pytest.raises(ProviderError):
        OpenMeteo(service(recorder)).time_zone((39.7392, -104.9903))

    (request,) = recorder.requests
    assert max(request.extensions["timeout"].values()) <= 3


def test_each_hour_takes_the_amounts_reported_at_its_end_and_the_higher_wind():
    item = forecast(
        hours=3,
        wind_speed_10m=[10.0, 30.0, 20.0],
        wind_direction_10m=[90, 315, 180],
        rain=[0.0, 0.2, 0.05],
        showers=[0.0, 0.05, 0.0],
        snowfall=[0.0, 0.0, 0.6],
        temperature_2m=[40.0, 41.0, 42.0],
        weather_code=[0, 63, 71],
    )

    (series,) = OpenMeteo(service(Recorder(httpx.Response(200, json=item)))).hourly(
        [(40.0, -100.0)], date(2026, 12, 10), date(2026, 12, 10)
    )

    first, second = series.at(START + timedelta(minutes=30)), series.at(START + timedelta(hours=1))
    assert (first.wind_mph, first.rain_in_hr, first.snow_in_hr) == (30.0, 0.25, 0.0)
    # The direction belongs to the reading the wind speed was taken from.
    assert (first.wind_from_degrees, second.wind_from_degrees) == (315, 315)
    assert (first.temperature_f, first.summary) == (40.0, "Rain")
    assert (second.wind_mph, second.rain_in_hr, second.snow_in_hr) == (30.0, 0.05, 0.6)
    assert second.summary == "Light snow"
    with pytest.raises(ValueError):
        series.at(START + timedelta(hours=2))  # the last reading only closes hour 1


def test_missing_values_count_as_none():
    item = forecast(hours=2, rain=[None, None], showers=[None, None], snowfall=[0.0, None])

    (series,) = OpenMeteo(service(Recorder(httpx.Response(200, json=item)))).hourly(
        [(40.0, -100.0)], date(2026, 12, 10), date(2026, 12, 10)
    )

    assert (series.rain_in_hr, series.snow_in_hr) == ((0.0,), (0.0,))


def test_many_locations_are_split_into_requests_of_100_and_keep_their_order():
    requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        lats = [float(v) for v in request.url.params["latitude"].split(",")]
        # Each location's wind speed echoes its latitude, so the order can be checked.
        return httpx.Response(200, json=[forecast(wind_speed_10m=[lat] * 4) for lat in lats])

    points = [(30 + i / 100, -100.0) for i in range(250)]
    series = OpenMeteo(service(handler)).hourly(points, date(2026, 12, 10), date(2026, 12, 10))

    # Requests run in parallel, so they may arrive in any order.
    assert sorted(len(r.url.params["latitude"].split(",")) for r in requests) == [50, 100, 100]
    assert [s.wind_mph[0] for s in series] == pytest.approx([lat for lat, _ in points])


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(400, json={"error": True, "reason": "Latitude must be in range"}),
        httpx.Response(200, json=[forecast()]),  # one forecast for two places
        httpx.Response(200, json=[forecast(), {"hourly": {}}]),
    ],
)
def test_unusable_forecasts_are_provider_errors(response):
    with pytest.raises(ProviderError):
        OpenMeteo(service(Recorder(response))).hourly(
            [(40.0, -100.0), (41.0, -100.0)], date(2026, 12, 10), date(2026, 12, 10)
        )


# ---------- OSRM ----------


def osrm_route(duration: float = 50.0) -> dict:
    return {
        "duration": duration,
        "geometry": {"coordinates": [[-100.0, 40.0], [-99.9, 40.0], [-99.8, 40.0]]},
        "legs": [{"annotation": {"duration": [10.0, 30.0]}}],
    }


def test_osrm_sends_lng_lat_pairs_and_scales_segment_times_to_the_total():
    recorder = Recorder(httpx.Response(200, json={"code": "Ok", "routes": [osrm_route()]}))

    (route,) = OsrmRouter(service(recorder)).routes(
        (40.0, -100.0), (40.0, -99.8), alternatives=2, departure=DEPARTURE, gross_weight_lb=71_000
    )

    request = recorder.requests[0]
    assert request.url.path.endswith("/-100.000000,40.000000;-99.800000,40.000000")
    params = request.url.params
    assert (params["alternatives"], params["overview"], params["geometries"]) == (
        "2",
        "full",
        "geojson",
    )
    # Segment durations add up to 40 s but the route takes 50 s (turns): scaled by 1.25.
    assert route.cumulative_seconds == pytest.approx((0, 12.5, 50))
    assert route.points[0] == (40.0, -100.0)


def test_osrm_via_requests_go_through_three_points_without_alternatives():
    recorder = Recorder(httpx.Response(200, json={"code": "Ok", "routes": [osrm_route()]}))

    OsrmRouter(service(recorder)).routes(
        (40.0, -100.0),
        (40.0, -99.8),
        via=(40.5, -99.9),
        alternatives=2,
        departure=DEPARTURE,
        gross_weight_lb=71_000,
    )

    request = recorder.requests[0]
    assert request.url.path.count(";") == 2
    assert request.url.params["alternatives"] == "false"


def test_osrm_no_route_is_reported_as_such():
    recorder = Recorder(httpx.Response(400, json={"code": "NoRoute", "message": "Impossible"}))

    with pytest.raises(NoRouteFound):
        OsrmRouter(service(recorder)).routes(
            (40.0, -100.0), (21.3, -157.8), departure=DEPARTURE, gross_weight_lb=71_000
        )


# ---------- shared HTTP behaviour ----------


def test_server_errors_and_timeouts_are_retried_once():
    ok = httpx.Response(200, json={"code": "Ok", "routes": [osrm_route()]})
    recorder = Recorder(httpx.Response(503), ok)

    OsrmRouter(service(recorder)).routes(
        (40.0, -100.0), (40.0, -99.8), departure=DEPARTURE, gross_weight_lb=71_000
    )
    assert len(recorder.requests) == 2

    failing = Recorder(httpx.ConnectTimeout("timed out"))
    with pytest.raises(ProviderError) as error:
        OsrmRouter(service(failing, "the OSRM demo server")).routes(
            (40.0, -100.0), (40.0, -99.8), departure=DEPARTURE, gross_weight_lb=71_000
        )
    assert len(failing.requests) == 2
    assert error.value.message == (
        "We couldn't get an answer from the OSRM demo server. Try again in a moment."
    )


def test_rate_limits_are_not_retried():
    recorder = Recorder(httpx.Response(429))

    with pytest.raises(ProviderBusy) as error:
        OpenMeteo(service(recorder, "Open-Meteo")).hourly(
            [(40.0, -100.0)], date(2026, 12, 10), date(2026, 12, 10)
        )

    assert len(recorder.requests) == 1
    assert error.value.message == "Open-Meteo is busy or over its daily limit. Try again later."


def test_pacer_spaces_calls_apart():
    pacer = Pacer(0.05)
    started = clock.monotonic()

    for _ in range(3):
        pacer.wait()

    assert clock.monotonic() - started >= 0.1
    assert Pacer.shared("example", 1.0) is Pacer.shared("example", 1.0)


# ---------- Nominatim ----------


def test_nominatim_searches_the_us_and_shortens_settlement_names():
    result = {
        "lat": "41.8755616",
        "lon": "-87.6244212",
        "name": "Chicago",
        "addresstype": "city",
        "display_name": "Chicago, South Chicago Township, Cook County, Illinois, United States",
        "address": {"city": "Chicago", "state": "Illinois", "country": "United States"},
    }
    recorder = Recorder(httpx.Response(200, json=[result]))

    place = NominatimGeocoder(service(recorder)).geocode("Chicago, IL")

    params = recorder.requests[0].url.params
    assert (params["q"], params["format"], params["countrycodes"], params["limit"]) == (
        "Chicago, IL",
        "jsonv2",
        "us",
        "1",
    )
    assert recorder.requests[0].headers["User-Agent"] == USER_AGENT
    assert (place.name, place.lat, place.lng) == ("Chicago, Illinois", 41.8755616, -87.6244212)


def test_nominatim_keeps_full_names_for_addresses():
    result = {
        "lat": "38.8977",
        "lon": "-77.0365",
        "name": "White House",
        "addresstype": "building",
        "display_name": "White House, 1600, Pennsylvania Avenue Northwest, Washington, "
        "District of Columbia, 20500, United States",
        "address": {"state": "District of Columbia"},
    }

    place = NominatimGeocoder(service(Recorder(httpx.Response(200, json=[result])))).geocode(
        "1600 Pennsylvania Ave"
    )

    assert place.name.startswith("White House, 1600, Pennsylvania Avenue Northwest")
    assert not place.name.endswith("United States")


def test_nominatim_names_the_city_at_a_position():
    result = {
        "name": "Denver",
        "addresstype": "city",
        "display_name": "Denver, Colorado, United States",
        "address": {"city": "Denver", "state": "Colorado", "country_code": "us"},
    }
    recorder = Recorder(httpx.Response(200, json=result))

    assert NominatimGeocoder(service(recorder)).name_at((39.7392, -104.9903)) == "Denver, Colorado"
    assert recorder.requests[0].url.path == "/reverse"


@pytest.mark.parametrize(
    "result", [{"address": {"country_code": "bd"}}, {"error": "Unable to geocode"}]
)
def test_nominatim_positions_outside_the_us_are_refused(result):
    with pytest.raises(OutsideCoverage):
        NominatimGeocoder(service(Recorder(httpx.Response(200, json=result)))).name_at((0.0, 0.0))


def test_nominatim_unknown_places_are_not_found():
    with pytest.raises(PlaceNotFound) as error:
        NominatimGeocoder(service(Recorder(httpx.Response(200, json=[])))).geocode("Atlantis")

    assert "Atlantis" in error.value.message


# ---------- TomTom ----------


def tomtom_route(points, *, progress=None, legs=None, total=400):
    route = {
        "summary": {"travelTimeInSeconds": total, "lengthInMeters": 1000},
        "legs": legs
        or [
            {
                "summary": {"travelTimeInSeconds": total},
                "points": [{"latitude": lat, "longitude": lng} for lat, lng in points],
            }
        ],
    }
    if progress is not None:
        route["progress"] = progress
    return route


def test_tomtom_geocodes_within_the_us():
    body = {
        "results": [
            {
                "type": "Geography",
                "position": {"lat": 39.74, "lon": -104.99},
                "address": {"freeformAddress": "Denver, CO"},
            }
        ]
    }
    recorder = Recorder(httpx.Response(200, json=body))

    place = TomTomGeocoder(service(recorder), "test-key").geocode("Denver, CO")

    request = recorder.requests[0]
    assert request.url.raw_path.startswith(b"/search/2/geocode/Denver%2C%20CO.json")
    assert (request.url.params["countrySet"], request.url.params["key"]) == ("US", "test-key")
    assert (place.name, place.lat, place.lng) == ("Denver, CO", 39.74, -104.99)


def test_tomtom_names_the_place_at_a_position():
    address = {"countryCode": "US", "freeformAddress": "1437 Bannock Street, Denver, CO 80202"}
    recorder = Recorder(httpx.Response(200, json={"addresses": [{"address": address}]}))

    name = TomTomGeocoder(service(recorder), "test-key").name_at((39.739212, -104.990341))

    assert name == "1437 Bannock Street, Denver, CO 80202"
    assert recorder.requests[0].url.path == "/search/2/reverseGeocode/39.73921,-104.99034.json"


@pytest.mark.parametrize(
    "addresses",
    [[{"address": {"countryCode": "BD", "freeformAddress": "Dhaka"}}], []],
)
def test_tomtom_positions_outside_the_us_are_refused(addresses):
    recorder = Recorder(httpx.Response(200, json={"addresses": addresses}))

    with pytest.raises(OutsideCoverage):
        TomTomGeocoder(service(recorder), "test-key").name_at((23.8103, 90.4125))


def test_tomtom_suggests_us_places_for_a_partly_typed_name():
    def result(name, **extra):
        return {"address": {"freeformAddress": name}} | extra

    body = {
        "results": [
            result("Dallas, TX", entityType="Municipality"),
            result("Dallas County, TX", entityType="CountrySecondarySubdivision"),
            result("Dallas, TX"),
            result("Dallas Parkway, Dallas, TX 75248"),
            {"address": {}},
        ]
    }
    recorder = Recorder(httpx.Response(200, json=body))

    names = TomTomSuggester(service(recorder), "test-key").suggest("dal")

    assert names == ["Dallas, TX", "Dallas Parkway, Dallas, TX 75248"]
    request = recorder.requests[0]
    assert request.url.raw_path.startswith(b"/search/2/search/dal.json")
    params = request.url.params
    assert (params["countrySet"], params["typeahead"], params["key"]) == ("US", "true", "test-key")


def test_open_meteo_suggests_settlements_with_their_state():
    body = {
        "results": [
            {"name": "Dallas", "admin1": "Texas", "feature_code": "PPLA2"},
            {"name": "Dallas", "admin1": "Oregon", "feature_code": "PPLA2"},
            {"name": "Dallas Love Field", "admin1": "Texas", "feature_code": "AIRP"},
        ]
    }
    recorder = Recorder(httpx.Response(200, json=body))

    names = OpenMeteoSuggester(service(recorder)).suggest("dal")

    assert names == ["Dallas, Texas", "Dallas, Oregon"]
    params = recorder.requests[0].url.params
    assert (params["name"], params["countryCode"]) == ("dal", "US")


def test_open_meteo_leaves_results_out_when_nothing_matches():
    recorder = Recorder(httpx.Response(200, json={"generationtime_ms": 0.1}))

    assert OpenMeteoSuggester(service(recorder)).suggest("zzzz") == []


@pytest.mark.parametrize(
    ("lookup", "seconds"),
    [
        (lambda s: TomTomSuggester(s, "k").suggest("dal"), 3),
        (lambda s: OpenMeteoSuggester(s).suggest("dal"), 3),
        (lambda s: TomTomGeocoder(s, "k").name_at((39.74, -104.99)), 3),
        (lambda s: NominatimGeocoder(s).name_at((39.74, -104.99)), 8),
    ],
)
def test_slow_place_lookups_are_given_up_before_the_browser_does(lookup, seconds):
    recorder = Recorder(httpx.ReadTimeout("slow"))

    with pytest.raises(ProviderError):
        lookup(service(recorder))

    (request,) = recorder.requests  # not retried
    assert max(request.extensions["timeout"].values()) == seconds


def test_tomtom_routes_a_truck_by_its_gross_weight_and_departure():
    points = [(40.0, -100.0), (40.0, -99.9), (40.0, -99.8)]
    progress = [
        {"pointIndex": 0, "travelTimeInSeconds": 0},
        {"pointIndex": 1, "travelTimeInSeconds": 100},
        {"pointIndex": 2, "travelTimeInSeconds": 400},
    ]
    recorder = Recorder(
        httpx.Response(200, json={"routes": [tomtom_route(points, progress=progress)]})
    )

    (route,) = TomTomRouter(service(recorder), "test-key").routes(
        points[0], points[-1], alternatives=2, departure=DEPARTURE, gross_weight_lb=71_000
    )

    request = recorder.requests[0]
    assert "/routing/1/calculateRoute/40.000000,-100.000000:40.000000,-99.800000/json" in str(
        request.url
    )
    params = request.url.params
    assert (params["travelMode"], params["vehicleCommercial"]) == ("truck", "true")
    assert params["vehicleWeight"] == str(round(71_000 * KG_PER_LB))
    assert params["departAt"] == "2030-01-01T14:00:00+00:00"
    assert (params["maxAlternatives"], params["extendedRouteRepresentation"]) == ("2", "travelTime")
    assert route.cumulative_seconds == pytest.approx((0, 100, 400))


def test_tomtom_departures_in_the_past_leave_now():
    recorder = Recorder(
        httpx.Response(200, json={"routes": [tomtom_route([(40, -100), (40, -99)])]})
    )

    TomTomRouter(service(recorder), "k").routes(
        (40, -100), (40, -99), departure=datetime.now(UTC) - timedelta(minutes=5), gross_weight_lb=1
    )

    assert recorder.requests[0].url.params["departAt"] == "now"


def test_tomtom_via_routes_use_leg_times_when_progress_does_not_fit():
    legs = [
        {
            "summary": {"travelTimeInSeconds": 100},
            "points": [
                {"latitude": 40.0, "longitude": -100.0},
                {"latitude": 40.5, "longitude": -99.9},
            ],
        },
        {
            "summary": {"travelTimeInSeconds": 300},
            "points": [
                {"latitude": 40.5, "longitude": -99.9},
                {"latitude": 40.0, "longitude": -99.8},
            ],
        },
    ]
    body = {"routes": [tomtom_route([], legs=legs, progress=[{"pointIndex": 99}])]}

    (route,) = TomTomRouter(service(Recorder(httpx.Response(200, json=body))), "k").routes(
        (40.0, -100.0), (40.0, -99.8), via=(40.5, -99.9), departure=DEPARTURE, gross_weight_lb=1
    )

    assert route.cumulative_seconds == pytest.approx((0, 100, 100, 400))


def test_tomtom_no_route_and_rejected_keys():
    no_route = httpx.Response(
        400, json={"detailedError": {"code": "NO_ROUTE_FOUND", "message": "No route"}}
    )
    with pytest.raises(NoRouteFound):
        TomTomRouter(service(Recorder(no_route)), "k").routes(
            (40.0, -100.0), (21.3, -157.8), departure=DEPARTURE, gross_weight_lb=1
        )

    with pytest.raises(ProviderError) as error:
        TomTomRouter(service(Recorder(httpx.Response(403)), "TomTom"), "secret-key").routes(
            (40.0, -100.0), (40.0, -99.0), departure=DEPARTURE, gross_weight_lb=1
        )
    assert "check TOMTOM_API_KEY" in str(error.value)
    assert "secret-key" not in str(error.value) + error.value.message


# ---------- caching ----------


@pytest.fixture
def cache():
    return LocMemCache("planning-tests", {})


def test_geocodes_are_cached_regardless_of_case_and_spacing(cache):
    inner = FakeGeocoder({"Denver, CO": (39.74, -104.99), "denver,  co": (0, 0)})
    geocoder = CachedGeocoder(inner, cache)

    first = geocoder.geocode("Denver, CO")
    second = geocoder.geocode("denver,  co")

    assert first == second
    assert inner.queries == ["Denver, CO"]


def test_suggestions_are_cached_also_when_there_are_none(cache):
    recorder = Recorder(httpx.Response(200, json={}))
    suggester = CachedSuggester(OpenMeteoSuggester(service(recorder)), cache)

    assert suggester.suggest("Zzzz  Z") == suggester.suggest("zzzz z") == []
    assert len(recorder.requests) == 1


def test_place_lookups_stop_at_the_daily_budget_and_geocoding_goes_on(cache):
    found = {"results": [{"address": {"freeformAddress": "Dallas, TX"}, "position": DALLAS}]}
    named = {"addresses": [{"address": {"countryCode": "US", "freeformAddress": "Dallas, TX"}}]}
    recorder = Recorder(*(httpx.Response(200, json=body) for body in (found, named, found)))
    budget = DailyBudget("TomTom", 2, cache)
    suggester = CachedSuggester(TomTomSuggester(service(recorder), "k"), cache, budget)
    geocoder = CachedGeocoder(TomTomGeocoder(service(recorder), "k"), cache, budget)

    suggester.suggest("dal")
    geocoder.name_at((32.78, -96.8))
    with pytest.raises(ProviderBusy):
        suggester.suggest("hou")
    with pytest.raises(ProviderBusy):
        geocoder.name_at((29.76, -95.37))

    # Cached answers cost nothing, and a plan's own geocodes are never refused.
    assert suggester.suggest("dal") == ["Dallas, TX"]
    assert geocoder.geocode("Dallas, TX").name == "Dallas, TX"
    assert len(recorder.requests) == 3


def test_only_uncached_forecast_locations_are_fetched(cache):
    inner = FakeWeather()
    weather = CachedWeather(inner, cache)
    day = date(2026, 12, 10)

    weather.hourly([(40.0, -100.0), (41.0, -100.0)], day, day)
    series = weather.hourly([(41.0, -100.0), (42.0, -100.0)], day, day)

    assert [call[0] for call in inner.calls] == [[(40.0, -100.0), (41.0, -100.0)], [(42.0, -100.0)]]
    assert len(series) == 2


def test_routes_are_cached_per_departure_hour(cache):
    inner = FakeRouter([line((40.0, -100.0), (40.0, -99.0))])
    router = CachedRouter(inner, cache)

    def ask(departure):
        return router.routes((40.0, -100.0), (40.0, -99.0), departure=departure, gross_weight_lb=1)

    ask(DEPARTURE)
    ask(DEPARTURE + timedelta(minutes=20))
    ask(DEPARTURE + timedelta(hours=1))

    assert len(inner.calls) == 2


# ---------- Wiring ----------


@pytest.mark.parametrize(
    ("api_key", "prefixes"),
    [
        (
            "test-key",
            [
                "http://stub.test/tomtom/search/2/geocode/",
                "http://stub.test/tomtom/search/2/search/",
                "http://stub.test/tomtom/routing/1/calculateRoute/",
            ],
        ),
        (
            "",
            [
                "http://stub.test/nominatim/search?",
                "http://stub.test/open-meteo-places/v1/search?",
                "http://stub.test/osrm/route/v1/driving/",
            ],
        ),
    ],
)
def test_providers_call_the_configured_base_urls(settings, api_key, prefixes):
    settings.TOMTOM_API_KEY = api_key
    settings.TOMTOM_BASE_URL = "http://stub.test/tomtom/"
    settings.NOMINATIM_BASE_URL = "http://stub.test/nominatim"
    settings.OSRM_BASE_URL = "http://stub.test/osrm/"
    settings.OPEN_METEO_BASE_URL = "http://stub.test/open-meteo"
    settings.OPEN_METEO_GEOCODING_BASE_URL = "http://stub.test/open-meteo-places"
    urls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        urls.append(str(request.url))
        return httpx.Response(404, json={})

    providers = build_providers(httpx.MockTransport(handler))
    with pytest.raises(ProviderError):
        providers.geocoder.geocode("Base URL test, ZZ")
    with pytest.raises(ProviderError):
        providers.suggester.suggest("Base URL test")
    with pytest.raises(ProviderError):
        providers.router.routes((10.0, 20.0), (10.5, 20.5), departure=DEPARTURE, gross_weight_lb=1)
    with pytest.raises(ProviderError):
        providers.weather.hourly([(10.0, 20.0)], START.date(), START.date())

    expected = [*prefixes, "http://stub.test/open-meteo/v1/forecast?"]
    assert len(urls) == len(expected)
    for url, prefix in zip(urls, expected, strict=True):
        assert url.startswith(prefix), url

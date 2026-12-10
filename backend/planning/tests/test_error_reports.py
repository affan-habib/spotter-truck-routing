"""What reaches Sentry: failures of the app or a provider, and never where a driver is going."""

import importlib
import io
import json

import httpx
import pytest
import sentry_sdk
from django.conf import settings
from django.core.cache import cache
from sentry_sdk.transport import Transport

from config import settings as settings_module
from config.wsgi import application
from planning.api import views
from planning.providers.base import PlaceNotFound, ProviderBusy, ProviderError
from planning.providers.http import JsonService
from planning.tests.test_api import suggest, trip

# Joined here, because reports quote the lines of code around an error.
KEY = "-".join(("tomtom", "key"))
PRIVATE = ("Denver", "Chicago", "39.7392", "203.0.113.7", "a-cookie", "a-browser", KEY)


class RecordingTransport(Transport):
    def __init__(self):
        super().__init__()
        self.events = []

    def capture_envelope(self, envelope):
        if event := envelope.get_event():
            self.events.append(event)


@pytest.fixture
def reports():
    cache.clear()
    transport = RecordingTransport()
    with sentry_sdk.isolation_scope():
        sentry_sdk.init(
            dsn="https://key@sentry.invalid/1", transport=transport, **settings.SENTRY_OPTIONS
        )
        yield transport.events
        sentry_sdk.init(dsn="")  # off again
    cache.clear()


def fail_planning(monkeypatch, fail):
    """Makes planning call `fail`, with a local variable that a report could include."""

    class Failing:
        def plan(self, request):
            origin = request.origin
            return fail(origin)

    monkeypatch.setattr(views, "get_planner", lambda: Failing())


def raising(error):
    def fail(origin):
        raise error

    return fail


def plan_over_wsgi():
    """Plans a trip as gunicorn would: Django's test client skips the code Sentry hooks into."""
    body = json.dumps(trip(origin="Denver, CO", destination="Chicago, IL")).encode()
    environ = {
        "REQUEST_METHOD": "POST",
        "PATH_INFO": "/api/routes/plan/",
        "QUERY_STRING": "from=Denver",
        "SERVER_NAME": "localhost",
        "SERVER_PORT": "80",
        "CONTENT_TYPE": "application/json",
        "CONTENT_LENGTH": str(len(body)),
        "REMOTE_ADDR": "203.0.113.7",
        "HTTP_X_FORWARDED_FOR": "203.0.113.7",
        "HTTP_REFERER": "http://localhost/?from=Denver",
        "HTTP_COOKIE": "session=a-cookie; other=a-cookie",
        "HTTP_USER_AGENT": "a-browser",
        "wsgi.input": io.BytesIO(body),
        "wsgi.errors": io.StringIO(),
        "wsgi.url_scheme": "http",
    }
    statuses = []
    response = application(environ, lambda status, headers, exc_info=None: statuses.append(status))
    b"".join(response)
    response.close()
    return int(statuses[0].split()[0])


def assert_private(events):
    sent = json.dumps(events, default=str)
    for private in PRIVATE:
        assert private not in sent


@pytest.mark.parametrize(
    ("error", "status", "shown"),
    [
        (RuntimeError("bug"), 500, "bug"),
        (ProviderError("TomTom", "HTTP 500 after one retry"), 502, "HTTP 500 after one retry"),
        (ProviderBusy("TomTom"), 503, "rate limit or quota reached"),
    ],
)
def test_a_failed_plan_is_reported_once_without_the_trip(
    monkeypatch, reports, error, status, shown
):
    fail_planning(monkeypatch, raising(error))

    assert plan_over_wsgi() == status

    assert [event["exception"]["values"][-1]["type"] for event in reports] == [type(error).__name__]
    assert reports[0]["request"]["url"] == "http://localhost/api/routes/plan/"
    assert shown in json.dumps(reports, default=str)
    assert_private(reports)


def test_provider_requests_leave_no_trace(monkeypatch, reports):
    """Their URLs hold places and the key."""
    seen = []

    def answer(request):
        seen.append(request)
        return httpx.Response(200, json={"position": "39.7392N"})

    def fail(origin):
        with httpx.Client(transport=httpx.MockTransport(answer)) as client:
            service = JsonService(client, "TomTom")
            url = f"https://api.tomtom.com/geocode/{origin}.json"
            position = service.json(service.get(url, {"key": KEY}))["position"]
        try:
            float(position)
        except ValueError as exc:
            raise ProviderError("TomTom", f"unexpected place format: {exc!r}") from exc

    fail_planning(monkeypatch, fail)

    assert plan_over_wsgi() == 502

    assert len(reports) == 1
    assert [value["type"] for value in reports[0]["exception"]["values"]] == [
        "ValueError",
        "ProviderError",
    ]
    assert_private(reports)
    assert not {"sentry-trace", "baggage"} & set(seen[0].headers)


def test_a_provider_that_keeps_failing_is_reported_once(monkeypatch, reports):
    for service in ("TomTom", "TomTom", "Open-Meteo"):
        fail_planning(monkeypatch, raising(ProviderBusy(service)))
        plan_over_wsgi()

    assert len(reports) == 2


def test_a_place_that_does_not_exist_is_not_reported(monkeypatch, reports):
    fail_planning(monkeypatch, raising(PlaceNotFound("Atlantis")))

    assert plan_over_wsgi() == 422
    assert reports == []


def test_failed_suggestions_are_not_reported(client, monkeypatch, reports):
    response, _ = suggest(client, monkeypatch, "denver", error=ProviderBusy("TomTom"))

    assert response.status_code == 503
    assert reports == []


def test_a_mistyped_dsn_does_not_stop_the_api(monkeypatch, caplog):
    monkeypatch.setenv("SENTRY_DSN", "not a dsn")

    importlib.reload(settings_module)

    assert "SENTRY_DSN is not a valid DSN" in caplog.text

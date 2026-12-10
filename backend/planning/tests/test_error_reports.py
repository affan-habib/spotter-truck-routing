"""What reaches Sentry: failures of the app or a provider, and never where a driver is going."""

import json

import pytest
import sentry_sdk
from django.conf import settings
from django.core.cache import cache
from sentry_sdk.transport import Transport

from planning.api import views
from planning.providers.base import PlaceNotFound, ProviderBusy, ProviderError
from planning.tests.test_api import post, suggest, trip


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
        sentry_sdk.init()  # without a DSN: off again


def fail_planning(monkeypatch, error):
    class Failing:
        def plan(self, request):
            origin = request.origin  # noqa: F841 - a local variable a report could include
            raise error

    monkeypatch.setattr(views, "get_planner", lambda: Failing())


@pytest.mark.parametrize(
    "error",
    [
        RuntimeError("bug"),
        ProviderError("TomTom", "HTTP 500 after one retry"),
        ProviderBusy("TomTom"),
    ],
)
def test_a_failed_plan_is_reported_once_without_the_trip(client, monkeypatch, reports, error):
    fail_planning(monkeypatch, error)

    post(client, trip(origin="Denver, CO", destination="Chicago, IL"))

    assert [event["exception"]["values"][-1]["type"] for event in reports] == [type(error).__name__]
    sent = json.dumps(reports, default=str)
    assert str(error) in sent
    assert "/api/routes/plan/" in sent
    for private in ("Denver", "Chicago", "127.0.0.1"):
        assert private not in sent


def test_a_place_that_does_not_exist_is_not_reported(client, monkeypatch, reports):
    fail_planning(monkeypatch, PlaceNotFound("Atlantis"))

    assert post(client, trip()).status_code == 422
    assert reports == []


def test_failed_suggestions_are_not_reported(client, monkeypatch, reports):
    response, _ = suggest(client, monkeypatch, "denver", error=ProviderBusy("TomTom"))

    assert response.status_code == 503
    assert reports == []

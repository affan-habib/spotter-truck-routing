from __future__ import annotations

from functools import cache

from django.conf import settings
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from ..providers.base import Geocoder, PlaceSuggester
from ..providers.factory import Providers, build_providers
from ..services.planner import Planner
from .serializers import (
    LocateRequestSerializer,
    PlanRequestSerializer,
    SuggestRequestSerializer,
    plan_to_json,
)

MIN_SUGGEST_LENGTH = 3


@cache
def get_providers() -> Providers:
    """One set per process, so the HTTP client, its connections and the pacers are shared."""
    return build_providers()


def get_suggester() -> PlaceSuggester:
    return get_providers().suggester


def get_geocoder() -> Geocoder:
    return get_providers().geocoder


@cache
def get_planner() -> Planner:
    providers = get_providers()
    return Planner(
        providers.geocoder,
        providers.router,
        providers.weather,
        tare_weight_lb=settings.TRUCK_TARE_WEIGHT_LB,
    )


class PlanRoutesView(APIView):
    """`POST /api/routes/plan/`: up to three routes, rated for weather risk, and a heatmap."""

    throttle_scope = "plan"

    def post(self, request: Request) -> Response:
        serializer = PlanRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        plan = get_planner().plan(serializer.plan_request())
        return Response(plan_to_json(plan))


class SuggestPlacesView(APIView):
    """
    `POST /api/places/suggest/`: place names for a partly typed origin or destination. A POST, so
    that typed addresses are not in a URL, which servers and proxies log.
    """

    throttle_scope = "suggest"

    def post(self, request: Request) -> Response:
        serializer = SuggestRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        query = serializer.validated_data["q"]
        # One or two letters match too much to be worth a provider request.
        names = get_suggester().suggest(query) if len(query) >= MIN_SUGGEST_LENGTH else []
        return Response({"suggestions": names})


class LocatePlaceView(APIView):
    """
    `POST /api/places/locate/`: the name of the place at the driver's position. A POST, so that
    the position is not in a URL, which servers and proxies log.
    """

    throttle_scope = "suggest"

    def post(self, request: Request) -> Response:
        serializer = LocateRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        point = (serializer.validated_data["lat"], serializer.validated_data["lng"])
        return Response({"name": get_geocoder().name_at(point)})


class HealthView(APIView):
    """`GET /api/health/`, for the host's health check."""

    def get(self, request: Request) -> Response:
        return Response({"status": "ok"})

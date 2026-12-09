from __future__ import annotations

from functools import cache

from django.conf import settings
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from ..providers.factory import build_providers
from ..services.planner import Planner
from .serializers import PlanRequestSerializer, plan_to_json


@cache
def get_planner() -> Planner:
    """One planner per process, so the HTTP client, its connections and the pacers are shared."""
    providers = build_providers()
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


class HealthView(APIView):
    """`GET /api/health/`, for the host's health check."""

    def get(self, request: Request) -> Response:
        return Response({"status": "ok"})

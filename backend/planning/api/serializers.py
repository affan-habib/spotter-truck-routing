"""Request validation and the response format of `POST /api/routes/plan/` (LLD section 1)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import serializers

from ..domain.geo import simplify
from ..domain.models import Checkpoint, Place, PlannedRoute
from ..services.planner import Plan, PlanRequest

MAX_LOAD_LB = 80_000
SAMPLE_INTERVALS = (10, 25, 50)
LATEST_PAST_DEPARTURE = timedelta(hours=1)
LATEST_FUTURE_DEPARTURE = timedelta(days=7)
# About 50 m: the drawn line stays on the road at street zoom, with far fewer points.
GEOMETRY_TOLERANCE_DEG = 0.0005


def _place_field(label: str) -> serializers.CharField:
    return serializers.CharField(
        min_length=2,
        max_length=200,
        error_messages={
            "required": f"Enter the {label}.",
            "blank": f"Enter the {label}.",
            "null": f"Enter the {label}.",
            "min_length": f"Enter at least 2 characters for the {label}.",
            "max_length": f"Use at most 200 characters for the {label}.",
        },
    )


class PlanRequestSerializer(serializers.Serializer):
    origin = _place_field("origin")
    destination = _place_field("destination")
    departure_time = serializers.DateTimeField(
        error_messages={
            "required": "Choose a departure time.",
            "null": "Choose a departure time.",
            "invalid": (
                "Enter the departure time as an ISO 8601 date and time, "
                "for example 2026-12-10T14:00:00Z."
            ),
        }
    )
    load_weight_lb = serializers.IntegerField(
        min_value=1,
        max_value=MAX_LOAD_LB,
        error_messages={
            "required": "Enter the load weight.",
            "null": "Enter the load weight.",
            "invalid": "Enter the load weight as a whole number of pounds.",
            "min_value": "Enter a load weight between 1 and 80,000 lb.",
            "max_value": "Enter a load weight between 1 and 80,000 lb.",
        },
    )
    sample_interval_miles = serializers.ChoiceField(
        choices=SAMPLE_INTERVALS,
        error_messages={
            "required": "Choose a sampling interval.",
            "null": "Choose a sampling interval.",
            "invalid_choice": "Choose a sampling interval of 10, 25 or 50 miles.",
        },
    )

    def validate_departure_time(self, value: datetime) -> datetime:
        raw = self.initial_data.get("departure_time")
        parsed = parse_datetime(raw) if isinstance(raw, str) else None
        if parsed is not None and parsed.tzinfo is None:
            raise serializers.ValidationError(
                "Include a time zone in the departure time, for example 2026-12-10T14:00:00Z."
            )
        now = timezone.now()
        if value < now - LATEST_PAST_DEPARTURE:
            raise serializers.ValidationError(
                "Choose a departure time no more than an hour in the past."
            )
        if value > now + LATEST_FUTURE_DEPARTURE:
            raise serializers.ValidationError("Choose a departure time within the next 7 days.")
        return value.astimezone(UTC)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["origin"].casefold() == attrs["destination"].casefold():
            raise serializers.ValidationError(
                {"destination": "Choose a destination that is different from the origin."}
            )
        return attrs

    def plan_request(self) -> PlanRequest:
        data = self.validated_data
        return PlanRequest(
            origin=data["origin"],
            destination=data["destination"],
            departure=data["departure_time"],
            load_lb=data["load_weight_lb"],
            interval_miles=data["sample_interval_miles"],
        )


class SuggestRequestSerializer(serializers.Serializer):
    q = serializers.CharField(
        max_length=200,
        error_messages={
            "required": "Enter part of a place name.",
            "blank": "Enter part of a place name.",
            "max_length": "Use at most 200 characters.",
        },
    )


class LocateRequestSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lng = serializers.FloatField(min_value=-180, max_value=180)


def plan_to_json(plan: Plan) -> dict[str, Any]:
    ranks = {route_id: rank for rank, route_id in enumerate(plan.ranked_ids, start=1)}
    grid = plan.heatmap.grid
    return {
        "origin": _place(plan.origin),
        "destination": _place(plan.destination),
        "departure_time": _timestamp(plan.request.departure),
        "time_zone": plan.time_zone,
        "load_weight_lb": plan.request.load_lb,
        "sample_interval_miles": plan.request.interval_miles,
        "routes": [_route(route, ranks[route.id]) for route in plan.routes],
        "recommended_route_id": plan.ranked_ids[0],
        "recommendation_reason": plan.recommendation_reason,
        "heatmap": {
            "bounds": [
                [round(grid.south, 5), round(grid.west, 5)],
                [round(grid.north, 5), round(grid.east, 5)],
            ],
            "rows": grid.rows,
            "cols": grid.cols,
            "hours": len(plan.heatmap.levels),
            "levels": [
                [None if level is None else int(level) for level in frame]
                for frame in plan.heatmap.levels
            ],
        },
        "data_sources": [
            {"role": source.role, "name": source.name, "url": source.url}
            for source in plan.data_sources
        ],
        "notices": list(plan.notices),
    }


def _place(place: Place) -> dict[str, Any]:
    return {"name": place.name, "lat": round(place.lat, 5), "lng": round(place.lng, 5)}


def _route(route: PlannedRoute, rank: int) -> dict[str, Any]:
    summary = route.summary
    return {
        "id": route.id,
        "name": route.name,
        "rank": rank,
        "distance_miles": round(route.geometry.distance_miles, 1),
        "duration_minutes": round(route.geometry.duration_seconds / 60),
        "geometry": [
            [round(lat, 5), round(lng, 5)]
            for lat, lng in simplify(route.geometry.points, GEOMETRY_TOLERANCE_DEG)
        ],
        "summary": {
            "miles_by_level": {
                level.wire_name: round(miles, 1) for level, miles in summary.miles_by_level.items()
            },
            "average_risk": round(summary.average_risk, 2),
            "worst_level": summary.worst_level.wire_name,
        },
        "checkpoints": [_checkpoint(checkpoint) for checkpoint in route.checkpoints],
    }


def _checkpoint(checkpoint: Checkpoint) -> dict[str, Any]:
    weather = checkpoint.weather
    return {
        "index": checkpoint.index,
        "lat": round(checkpoint.position[0], 5),
        "lng": round(checkpoint.position[1], 5),
        "mile": round(checkpoint.mile, 1),
        "eta": _timestamp(checkpoint.eta),
        "weather": {
            "wind_mph": round(weather.wind_mph, 2),
            "wind_from_degrees": weather.wind_from_degrees,
            "rain_in_hr": round(weather.rain_in_hr, 3),
            "snow_in_hr": round(weather.snow_in_hr, 3),
            "temperature_f": (
                None if weather.temperature_f is None else round(weather.temperature_f, 1)
            ),
            "summary": weather.summary,
        },
        "risk_level": checkpoint.level.wire_name,
        "risk_reasons": list(checkpoint.reasons),
    }


def _timestamp(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")

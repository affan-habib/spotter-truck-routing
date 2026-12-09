"""
Routing through the public OSRM demo server: the keyless development fallback (ADR-0004).

The demo server plans car routes, ignores departure time and vehicle weight, and has no
availability guarantee, so it is never used when a TomTom key is configured. Its usage policy
asks for an identifying User-Agent and light use: requests are spaced one second apart and
routes are cached.
"""

from __future__ import annotations

from datetime import datetime
from itertools import accumulate
from typing import Any

from ..domain.geo import route_geometry
from ..domain.models import LatLng, RouteGeometry
from .base import DataSource, NoRouteFound, ProviderError
from .http import JsonService

BASE_URL = "https://router.project-osrm.org"
NO_ROUTE_CODES = {"NoRoute", "NoSegment"}


class OsrmRouter:
    source = DataSource(
        "routing", "OSRM demo server (OpenStreetMap data)", "https://project-osrm.org"
    )
    notice = (
        "Development mode: routes come from the public OSRM demo server. They are car routes "
        "and do not respect truck or weight restrictions."
    )

    def __init__(self, service: JsonService, base_url: str = BASE_URL) -> None:
        self._service = service
        self._url = base_url.rstrip("/") + "/route/v1/driving/"

    def routes(
        self,
        origin: LatLng,
        destination: LatLng,
        *,
        via: LatLng | None = None,
        alternatives: int = 0,
        departure: datetime,
        gross_weight_lb: int,
    ) -> list[RouteGeometry]:
        stops = [origin, *([via] if via else []), destination]
        path = ";".join(f"{lng:.6f},{lat:.6f}" for lat, lng in stops)
        response = self._service.get(
            self._url + path,
            {
                # OSRM only offers alternatives between two points.
                "alternatives": str(alternatives) if alternatives and via is None else "false",
                "overview": "full",
                "geometries": "geojson",
                "annotations": "duration",
                "steps": "false",
            },
        )
        body = self._service.json(response)
        code = body.get("code") if isinstance(body, dict) else None
        if code in NO_ROUTE_CODES:
            raise NoRouteFound()
        if response.status_code != 200 or code != "Ok":
            raise ProviderError(self._service.service, f"HTTP {response.status_code}, code {code}")
        try:
            routes = [_geometry(route) for route in body["routes"]]
        except (KeyError, TypeError, ValueError) as exc:
            raise ProviderError(self._service.service, f"unexpected route format: {exc!r}") from exc
        if not routes:
            raise NoRouteFound()
        return routes


def _geometry(route: dict[str, Any]) -> RouteGeometry:
    """
    OSRM gives the duration of every segment of the full geometry. Those durations leave out
    turn penalties, so they are scaled to add up to the route's total duration.
    """
    points = [(lat, lng) for lng, lat in route["geometry"]["coordinates"]]
    total = float(route["duration"])
    durations = [d for leg in route["legs"] for d in leg.get("annotation", {}).get("duration", [])]
    if len(durations) == len(points) - 1 and sum(durations) > 0:
        scale = total / sum(durations)
        elapsed = [0.0, *accumulate(d * scale for d in durations)]
        return route_geometry(points, dict(enumerate(elapsed)))
    return route_geometry(points, {0: 0.0, len(points) - 1: total})

"""
TomTom truck routing and geocoding, used whenever `TOMTOM_API_KEY` is set (ADR-0004).

The key is sent as a query parameter, so URLs from these requests must never be logged.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote

import httpx

from ..domain.geo import route_geometry
from ..domain.models import LatLng, Place, RouteGeometry
from .base import (
    MAX_SUGGESTIONS,
    DataSource,
    NoRouteFound,
    OutsideCoverage,
    PlaceNotFound,
    ProviderError,
    unique_names,
)
from .http import QUICK_TIMEOUT, JsonService

BASE_URL = "https://api.tomtom.com"
KG_PER_LB = 0.45359237
NO_ROUTE_CODES = {"NO_ROUTE_FOUND", "MAP_MATCHING_FAILURE"}


class TomTomGeocoder:
    source = DataSource("geocoding", "TomTom Search API", "https://www.tomtom.com")

    def __init__(self, service: JsonService, api_key: str, base_url: str = BASE_URL) -> None:
        self._service = service
        self._key = api_key
        self._base_url = base_url.rstrip("/")

    def geocode(self, query: str) -> Place:
        response = self._service.get(
            f"{self._base_url}/search/2/geocode/{quote(query, safe='')}.json",
            {"key": self._key, "countrySet": "US", "limit": 1},
        )
        if response.status_code != 200:
            raise ProviderError(self._service.service, _describe(response))
        body = self._service.json(response)
        results = body.get("results") if isinstance(body, dict) else None
        if not results:
            raise PlaceNotFound(query)
        first = results[0]
        try:
            return Place(
                name=(first.get("address") or {}).get("freeformAddress") or query,
                lat=float(first["position"]["lat"]),
                lng=float(first["position"]["lon"]),
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise ProviderError(self._service.service, f"unexpected place format: {exc!r}") from exc

    def name_at(self, point: LatLng) -> str:
        response = self._service.get(
            f"{self._base_url}/search/2/reverseGeocode/{point[0]:.5f},{point[1]:.5f}.json",
            {"key": self._key},
            timeout=QUICK_TIMEOUT,
            retry=False,
        )
        if response.status_code != 200:
            raise ProviderError(self._service.service, _describe(response))
        body = self._service.json(response)
        try:
            addresses = [result["address"] for result in body.get("addresses") or []]
            if not addresses or addresses[0].get("countryCode") != "US":
                raise OutsideCoverage()
            return str(addresses[0]["freeformAddress"])
        except (KeyError, TypeError, AttributeError) as exc:
            raise ProviderError(self._service.service, f"unexpected place format: {exc!r}") from exc


# States and counties are too large to start or end a trip in.
AREAS = {"Country", "CountrySubdivision", "CountrySecondarySubdivision"}


class TomTomSuggester:
    """Place names for a partly typed query, from TomTom's fuzzy search in predictive mode."""

    def __init__(self, service: JsonService, api_key: str, base_url: str = BASE_URL) -> None:
        self._service = service
        self._key = api_key
        self._base_url = base_url.rstrip("/")

    def suggest(self, query: str) -> list[str]:
        response = self._service.get(
            f"{self._base_url}/search/2/search/{quote(query, safe='')}.json",
            {
                "key": self._key,
                "countrySet": "US",
                "typeahead": "true",
                # Cities, ZIP codes, streets and addresses; no shops or other points of interest.
                "idxSet": "Geo,PAD,Addr,Str",
                "limit": 2 * MAX_SUGGESTIONS,  # some are dropped below
            },
            timeout=QUICK_TIMEOUT,
            retry=False,
        )
        if response.status_code != 200:
            raise ProviderError(self._service.service, _describe(response))
        body = self._service.json(response)
        try:
            names = [
                (result.get("address") or {}).get("freeformAddress")
                for result in body.get("results") or []
                if result.get("entityType") not in AREAS
            ]
        except (TypeError, AttributeError) as exc:
            raise ProviderError(self._service.service, f"unexpected place format: {exc!r}") from exc
        return unique_names(names)


class TomTomRouter:
    source = DataSource("routing", "TomTom Routing API (truck)", "https://www.tomtom.com")
    notice = None

    def __init__(self, service: JsonService, api_key: str, base_url: str = BASE_URL) -> None:
        self._service = service
        self._key = api_key
        self._base_url = base_url.rstrip("/")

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
        locations = ":".join(f"{lat:.6f},{lng:.6f}" for lat, lng in stops)
        response = self._service.get(
            f"{self._base_url}/routing/1/calculateRoute/{locations}/json",
            {
                "key": self._key,
                "travelMode": "truck",
                "vehicleCommercial": "true",
                "vehicleWeight": round(gross_weight_lb * KG_PER_LB),
                "routeType": "fastest",
                "departAt": _depart_at(departure),
                # Elapsed time at points along the route, for checkpoint ETAs.
                "extendedRouteRepresentation": "travelTime",
                "maxAlternatives": alternatives if via is None else 0,
            },
        )
        if response.status_code == 400 and _error_code(response) in NO_ROUTE_CODES:
            raise NoRouteFound()
        if response.status_code != 200:
            raise ProviderError(self._service.service, _describe(response))
        body = self._service.json(response)
        try:
            routes = [_geometry(route) for route in body.get("routes") or []]
        except (KeyError, TypeError, ValueError, AttributeError) as exc:
            raise ProviderError(self._service.service, f"unexpected route format: {exc!r}") from exc
        if not routes:
            raise NoRouteFound()
        return routes


def _depart_at(departure: datetime) -> str:
    """TomTom rejects departure times in the past, so those become "now"."""
    if departure <= datetime.now(UTC):
        return "now"
    return departure.astimezone(UTC).isoformat(timespec="seconds")


def _geometry(route: dict[str, Any]) -> RouteGeometry:
    """
    Joins the legs' points and anchors elapsed times to them. The route's `progress` entries
    give the elapsed time at point indices. If those indices do not fit the joined points, the
    end of each leg (from the leg summaries) is used instead.
    """
    legs = route["legs"]
    points = [(p["latitude"], p["longitude"]) for leg in legs for p in leg["points"]]
    total = float(route["summary"]["travelTimeInSeconds"])
    progress = route.get("progress") or []

    if progress:
        # Legs may or may not repeat their shared boundary point; accept either numbering.
        joined_without_repeats = _without_repeated_boundaries(legs)
        for candidate in (points, joined_without_repeats):
            if progress[-1].get("pointIndex") == len(candidate) - 1:
                known = {0: 0.0, len(candidate) - 1: total}
                known.update(
                    (int(entry["pointIndex"]), float(entry["travelTimeInSeconds"]))
                    for entry in progress
                    if "travelTimeInSeconds" in entry
                )
                return route_geometry(candidate, known)

    known = {0: 0.0}
    end, elapsed = -1, 0.0
    for leg in legs:
        end += len(leg["points"])
        elapsed += float(leg["summary"]["travelTimeInSeconds"])
        known[end] = elapsed
    known[len(points) - 1] = total
    return route_geometry(points, known)


def _without_repeated_boundaries(legs: list[dict[str, Any]]) -> list[LatLng]:
    joined: list[LatLng] = []
    for leg in legs:
        leg_points = [(p["latitude"], p["longitude"]) for p in leg["points"]]
        if joined and leg_points and leg_points[0] == joined[-1]:
            leg_points = leg_points[1:]
        joined.extend(leg_points)
    return joined


def _error_code(response: httpx.Response) -> str | None:
    try:
        body = response.json()
    except ValueError:
        return None
    detailed = body.get("detailedError") if isinstance(body, dict) else None
    return detailed.get("code") if isinstance(detailed, dict) else None


def _describe(response: httpx.Response) -> str:
    """Status and TomTom's error code, for logs. Never includes the URL, which holds the key."""
    hint = " (check TOMTOM_API_KEY)" if response.status_code in (401, 403) else ""
    return f"HTTP {response.status_code}, code {_error_code(response)}{hint}"

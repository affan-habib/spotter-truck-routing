"""
Geocoding through OpenStreetMap's Nominatim: the keyless development fallback (ADR-0004).

Nominatim's usage policy (https://operations.osmfoundation.org/policies/nominatim/) allows at
most one request per second per application, requires an identifying User-Agent, expects
results to be cached and forbids bulk geocoding. This adapter spaces requests one second apart
across the process, every result is cached, and only the two places a driver types and the
driver's own position, when they ask for it, are ever looked up.
"""

from __future__ import annotations

import httpx

from ..domain.models import LatLng, Place
from .base import DataSource, OutsideCoverage, PlaceNotFound, ProviderError
from .http import JsonService

BASE_URL = "https://nominatim.openstreetmap.org"
# The public server often needs several seconds. The browser waits 10 for a position's name.
NAME_TIMEOUT = httpx.Timeout(8.0, connect=2.0)


class NominatimGeocoder:
    source = DataSource(
        "geocoding",
        "Nominatim (© OpenStreetMap contributors)",
        "https://nominatim.openstreetmap.org",
    )

    def __init__(self, service: JsonService, base_url: str = BASE_URL) -> None:
        self._service = service
        self._url = base_url.rstrip("/")

    def geocode(self, query: str) -> Place:
        response = self._service.get(
            f"{self._url}/search",
            {
                "q": query,
                "format": "jsonv2",
                "limit": 1,
                "countrycodes": "us",
                "accept-language": "en",
                "addressdetails": 1,
            },
        )
        if response.status_code != 200:
            raise ProviderError(self._service.service, f"HTTP {response.status_code}")
        results = self._service.json(response)
        if not isinstance(results, list):
            raise ProviderError(self._service.service, "unexpected search format")
        if not results:
            raise PlaceNotFound(query)
        first = results[0]
        try:
            return Place(
                name=_short_name(first, query), lat=float(first["lat"]), lng=float(first["lon"])
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise ProviderError(self._service.service, f"unexpected place format: {exc!r}") from exc

    def name_at(self, point: LatLng) -> str:
        response = self._service.get(
            f"{self._url}/reverse",
            {
                "lat": f"{point[0]:.5f}",
                "lon": f"{point[1]:.5f}",
                "format": "jsonv2",
                "zoom": 10,  # the city: a full address here is often not found again by a search
                "accept-language": "en",
                "addressdetails": 1,
            },
            timeout=NAME_TIMEOUT,
            retry=False,
        )
        if response.status_code != 200:
            raise ProviderError(self._service.service, f"HTTP {response.status_code}")
        result = self._service.json(response)
        if not isinstance(result, dict):
            raise ProviderError(self._service.service, "unexpected reverse format")
        # A point in the sea has an "error" and no address.
        if (result.get("address") or {}).get("country_code") != "us":
            raise OutsideCoverage()
        return _short_name(result, f"{point[0]:.5f}, {point[1]:.5f}")


SETTLEMENT_TYPES = {"city", "town", "village", "hamlet", "municipality", "suburb", "county"}


def _short_name(result: dict, query: str) -> str:
    """
    "Chicago, Illinois" for a settlement instead of the full display name, which lists the
    township and county too. Other results, such as street addresses, keep the display name.
    """
    state = (result.get("address") or {}).get("state")
    name = result.get("name")
    if result.get("addresstype") in SETTLEMENT_TYPES and name and state and name != state:
        return f"{name}, {state}"
    return str(result.get("display_name") or query).removesuffix(", United States")

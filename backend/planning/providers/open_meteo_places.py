"""
Place suggestions from Open-Meteo's geocoding API: the keyless development fallback (ADR-0012).

Nominatim, which geocodes in development, forbids autocomplete in its usage policy. Open-Meteo's
search matches the start of a name and knows cities and ZIP codes, but no street addresses. Its
data comes from GeoNames.
"""

from __future__ import annotations

from .base import MAX_SUGGESTIONS, ProviderError, unique_names
from .http import QUICK_TIMEOUT, JsonService

BASE_URL = "https://geocoding-api.open-meteo.com"


class OpenMeteoSuggester:
    def __init__(self, service: JsonService, base_url: str = BASE_URL) -> None:
        self._service = service
        self._url = base_url.rstrip("/") + "/v1/search"

    def suggest(self, query: str) -> list[str]:
        response = self._service.get(
            self._url,
            {
                "name": query,
                "countryCode": "US",
                "language": "en",
                "count": 2 * MAX_SUGGESTIONS,  # some are dropped below
            },
            timeout=QUICK_TIMEOUT,
            retry=False,
        )
        if response.status_code != 200:
            raise ProviderError(self._service.service, f"HTTP {response.status_code}")
        body = self._service.json(response)
        try:
            names = [
                f"{place['name']}, {place['admin1']}"
                for place in body.get("results") or []
                # GeoNames codes: PPL… are cities, towns and villages.
                if str(place.get("feature_code", "")).startswith("PPL") and place.get("admin1")
            ]
        except (KeyError, TypeError, AttributeError) as exc:
            raise ProviderError(self._service.service, f"unexpected place format: {exc!r}") from exc
        return unique_names(names)

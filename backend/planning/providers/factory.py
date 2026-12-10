"""Chooses and wires the providers from the settings (ADR-0004, ADR-0005)."""

from __future__ import annotations

from dataclasses import dataclass

import httpx
from django.conf import settings
from django.core.cache import caches

from .base import Geocoder, PlaceSuggester, Router, WeatherProvider
from .cached import CachedGeocoder, CachedRouter, CachedSuggester, CachedWeather, DailyBudget
from .http import JsonService, build_client
from .nominatim import NominatimGeocoder
from .open_meteo import OpenMeteo
from .open_meteo_places import OpenMeteoSuggester
from .osrm import OsrmRouter
from .tomtom import TomTomGeocoder, TomTomRouter, TomTomSuggester

# The OSRM demo server and Nominatim ask for light use; Nominatim allows one request a second.
FALLBACK_MIN_INTERVAL_SECONDS = 1.0


@dataclass(frozen=True)
class Providers:
    geocoder: Geocoder
    router: Router
    weather: WeatherProvider
    suggester: PlaceSuggester


def build_providers(transport: httpx.BaseTransport | None = None) -> Providers:
    """TomTom when `TOMTOM_API_KEY` is set, otherwise the keyless development fallback."""
    client = build_client(settings.HTTP_USER_AGENT, transport)
    cache = caches["default"]

    geocoder: Geocoder
    router: Router
    suggester: PlaceSuggester
    lookup_budget: DailyBudget | None = None
    if settings.TOMTOM_API_KEY:
        tomtom = JsonService(client, "TomTom")
        geocoder = TomTomGeocoder(tomtom, settings.TOMTOM_API_KEY, settings.TOMTOM_BASE_URL)
        suggester = TomTomSuggester(tomtom, settings.TOMTOM_API_KEY, settings.TOMTOM_BASE_URL)
        router = TomTomRouter(tomtom, settings.TOMTOM_API_KEY, settings.TOMTOM_BASE_URL)
        lookup_budget = DailyBudget("TomTom", settings.PLACE_LOOKUP_DAILY_LIMIT, cache)
    else:
        geocoder = NominatimGeocoder(
            JsonService(client, "Nominatim", min_interval=FALLBACK_MIN_INTERVAL_SECONDS),
            settings.NOMINATIM_BASE_URL,
        )
        suggester = OpenMeteoSuggester(
            JsonService(client, "Open-Meteo"), settings.OPEN_METEO_GEOCODING_BASE_URL
        )
        router = OsrmRouter(
            JsonService(client, "the OSRM demo server", min_interval=FALLBACK_MIN_INTERVAL_SECONDS),
            settings.OSRM_BASE_URL,
        )

    return Providers(
        geocoder=CachedGeocoder(geocoder, cache, lookup_budget),
        router=CachedRouter(router, cache),
        weather=CachedWeather(
            OpenMeteo(JsonService(client, "Open-Meteo"), settings.OPEN_METEO_BASE_URL), cache
        ),
        suggester=CachedSuggester(suggester, cache, lookup_budget),
    )

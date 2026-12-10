"""
Django settings, configured through environment variables (see `.env.example`).

The API is stateless: it has no models and no database. Provider responses are cached in
Django's cache, in process memory by default or in Redis when `REDIS_URL` is set.
"""

import logging
import os
from pathlib import Path

import sentry_sdk
from sentry_sdk.integrations.django import DjangoIntegration
from sentry_sdk.utils import BadDsn

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_env_file(path: Path) -> None:
    """Reads KEY=VALUE lines from a local `.env` file. Variables already set take precedence."""
    if not path.is_file():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


def _env_bool(name: str, default: bool) -> bool:
    return os.environ.get(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def _env_list(name: str, default: str) -> list[str]:
    return [item.strip() for item in os.environ.get(name, default).split(",") if item.strip()]


_load_env_file(BASE_DIR / ".env")

# Production must set DJANGO_SECRET_KEY. The API signs nothing today, but Django requires a key.
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "django-insecure-local-development-only")
DEBUG = _env_bool("DJANGO_DEBUG", False)
ALLOWED_HOSTS = _env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")

INSTALLED_APPS = [
    "corsheaders",
    "rest_framework",
    "planning",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
TEMPLATES: list[dict] = []
DATABASES: dict[str, dict] = {}

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = False
USE_TZ = True

# Hosts such as Render and Fly.io terminate HTTPS and say so in this header.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Cross-origin requests: only the frontend's origins, and only for the API.
CORS_ALLOWED_ORIGINS = _env_list("CORS_ALLOWED_ORIGINS", "http://localhost:3000")
if DEBUG:
    # Any local port during development.
    CORS_ALLOWED_ORIGIN_REGEXES = [r"^http://(localhost|127\.0\.0\.1)(:\d+)?$"]
CORS_URLS_REGEX = r"^/api/.*$"

REDIS_URL = os.environ.get("REDIS_URL", "")
if REDIS_URL:
    CACHES = {
        "default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS_URL}
    }
else:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            # One entry per forecast location, so far more than the default 300.
            "OPTIONS": {"MAX_ENTRIES": 5000},
        }
    }

REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.ScopedRateThrottle"],
    "DEFAULT_THROTTLE_RATES": {
        "plan": os.environ.get("PLAN_THROTTLE_RATE", "20/min"),
        "suggest": os.environ.get("SUGGEST_THROTTLE_RATE", "30/min"),
    },
    # Number of proxies in front of the app, so throttling sees the client's address.
    "NUM_PROXIES": int(os.environ.get("TRUSTED_PROXY_COUNT", "0")),
    "EXCEPTION_HANDLER": "planning.api.exceptions.handle_exception",
}

# Providers (ADR-0004, ADR-0005). Without a TomTom key, the keyless development fallback is used.
TOMTOM_API_KEY = os.environ.get("TOMTOM_API_KEY", "")
# Suggestions and position lookups sent to TomTom in a day, for all visitors together. They share
# the free quota of 2,500 requests with planning, which must always have some left. Counted per
# process unless REDIS_URL is set.
PLACE_LOOKUP_DAILY_LIMIT = int(os.environ.get("PLACE_LOOKUP_DAILY_LIMIT", "800"))
TRUCK_TARE_WEIGHT_LB = int(os.environ.get("TRUCK_TARE_WEIGHT_LB", "35000"))
HTTP_USER_AGENT = os.environ.get("HTTP_USER_AGENT", "weather-aware-truck-routing/0.1")

# Provider base URLs. The defaults are the public services; end-to-end tests use a local stub.
TOMTOM_BASE_URL = os.environ.get("TOMTOM_BASE_URL") or "https://api.tomtom.com"
OSRM_BASE_URL = os.environ.get("OSRM_BASE_URL") or "https://router.project-osrm.org"
NOMINATIM_BASE_URL = os.environ.get("NOMINATIM_BASE_URL") or "https://nominatim.openstreetmap.org"
OPEN_METEO_BASE_URL = os.environ.get("OPEN_METEO_BASE_URL") or "https://api.open-meteo.com"
OPEN_METEO_GEOCODING_BASE_URL = (
    os.environ.get("OPEN_METEO_GEOCODING_BASE_URL") or "https://geocoding-api.open-meteo.com"
)

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "loggers": {"planning": {"handlers": ["console"], "level": "INFO"}},
}


# Error reports (ADR-0014). Without a DSN nothing is sent. Typed places, the driver's position,
# client addresses and provider keys stay here. The automatic integrations are off because the
# httpx one would record provider URLs, which contain most of those, and add tracing headers to
# provider requests.
def _without_chained_messages(event: dict, hint: dict) -> dict:
    """Parsing errors quote what they could not parse, which can be a place or a position."""
    for chained in event.get("exception", {}).get("values", [])[:-1]:
        chained["value"] = ""
    return event


SENTRY_DSN = os.environ.get("SENTRY_DSN", "")
SENTRY_OPTIONS = {
    "release": os.environ.get("RENDER_GIT_COMMIT"),
    "auto_enabling_integrations": False,
    "integrations": [DjangoIntegration()],
    "before_send": _without_chained_messages,
    "data_collection": {
        "user_info": False,
        "cookies": {"mode": "off"},
        "http_headers": {"request": {"mode": "off"}},
        "http_bodies": [],
        "url_query_params": {"mode": "off"},
        "stack_frame_variables": False,
    },
}
if SENTRY_DSN:
    try:
        sentry_sdk.init(dsn=SENTRY_DSN, **SENTRY_OPTIONS)
    except BadDsn:
        # A typing mistake in an optional setting must not take the API down.
        logging.getLogger(__name__).error("SENTRY_DSN is not a valid DSN: errors are not reported")

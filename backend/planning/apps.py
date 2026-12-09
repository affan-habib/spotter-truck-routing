from django.apps import AppConfig


class PlanningConfig(AppConfig):
    """Route planning: geocoding, routing, weather, risk and the recommendation."""

    name = "planning"
    default_auto_field = "django.db.models.BigAutoField"

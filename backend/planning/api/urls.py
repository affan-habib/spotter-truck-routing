from django.urls import path

from .views import HealthView, PlanRoutesView, SuggestPlacesView

urlpatterns = [
    path("routes/plan/", PlanRoutesView.as_view(), name="plan-routes"),
    path("places/suggest/", SuggestPlacesView.as_view(), name="suggest-places"),
    path("health/", HealthView.as_view(), name="health"),
]

from django.urls import path

from .views import HealthView, LocatePlaceView, PlanRoutesView, SuggestPlacesView

urlpatterns = [
    path("routes/plan/", PlanRoutesView.as_view(), name="plan-routes"),
    path("places/suggest/", SuggestPlacesView.as_view(), name="suggest-places"),
    path("places/locate/", LocatePlaceView.as_view(), name="locate-place"),
    path("health/", HealthView.as_view(), name="health"),
]

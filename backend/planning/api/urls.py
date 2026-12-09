from django.urls import path

from .views import HealthView, PlanRoutesView

urlpatterns = [
    path("routes/plan/", PlanRoutesView.as_view(), name="plan-routes"),
    path("health/", HealthView.as_view(), name="health"),
]

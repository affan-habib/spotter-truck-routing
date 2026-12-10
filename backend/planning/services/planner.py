"""
Plans weather-aware truck routes: the work behind `POST /api/routes/plan/`.

1. Geocode both places, in parallel.
2. Ask the router for routes, then for via-point candidates until there are three distinct ones.
3. Place checkpoints along each route and estimate when the truck reaches each one.
4. Fetch hourly forecasts for every checkpoint and heatmap cell in one batched call.
5. Classify each checkpoint, summarise and rank the routes, and build the heatmap.

Providers are passed in, so this module has no knowledge of HTTP, caching or Django.
"""

from __future__ import annotations

import logging
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from functools import partial

from ..domain.alternatives import is_distinct, via_points
from ..domain.geo import haversine_miles
from ..domain.heatmap import HOURS, Heatmap, HeatmapGrid, build_grid, hourly_levels
from ..domain.models import (
    Checkpoint,
    HourlySeries,
    LatLng,
    Place,
    PlannedRoute,
    RouteGeometry,
    Weather,
)
from ..domain.ranking import rank_routes, recommendation_reason
from ..domain.risk import classify
from ..domain.sampling import Sample, place_checkpoints
from ..domain.summary import summarize
from ..providers.base import (
    DataSource,
    Geocoder,
    NoRouteFound,
    PlanningError,
    ProviderBusy,
    ProviderError,
    Router,
    WeatherProvider,
)

logger = logging.getLogger(__name__)

MAX_ROUTES = 3
ROUTE_LETTERS = "ABC"
SAME_PLACE_MILES = 1.0
# Forecast locations are rounded to this grid (about 3 miles), which merges shared stretches.
FORECAST_STEP_DEG = 0.05
# Beyond this many checkpoint locations, nearby checkpoints share a forecast (ADR-0005).
MAX_CHECKPOINT_LOCATIONS = 300


@dataclass(frozen=True)
class PlanRequest:
    origin: str
    destination: str
    departure: datetime  # timezone-aware
    load_lb: int
    interval_miles: int


@dataclass(frozen=True)
class Plan:
    request: PlanRequest
    origin: Place
    destination: Place
    routes: tuple[PlannedRoute, ...]
    """In the order they were found: Route A, B, C."""
    ranked_ids: tuple[str, ...]
    """Route ids, best first."""
    recommendation_reason: str
    heatmap: Heatmap
    data_sources: tuple[DataSource, ...]
    notices: tuple[str, ...]
    time_zone: str | None
    """IANA name of the origin's time zone, or `None` when it could not be looked up."""


class SamePlace(PlanningError):
    def __init__(self) -> None:
        super().__init__(
            "The origin and destination are the same place. Choose two different places."
        )


class Planner:
    def __init__(
        self,
        geocoder: Geocoder,
        router: Router,
        weather: WeatherProvider,
        *,
        tare_weight_lb: int,
    ) -> None:
        self._geocoder = geocoder
        self._router = router
        self._weather = weather
        self._tare_weight_lb = tare_weight_lb

    def plan(self, request: PlanRequest) -> Plan:
        departure = request.departure.astimezone(UTC)
        origin, destination = self._geocode(request.origin, request.destination)
        if haversine_miles(origin.position, destination.position) < SAME_PLACE_MILES:
            raise SamePlace()

        geometries, notices = self._find_routes(origin, destination, departure, request.load_lb)
        samples = [place_checkpoints(g, request.interval_miles, departure) for g in geometries]
        grid = build_grid(geometries)
        longest = max(g.duration_seconds for g in geometries)
        # The time zone is looked up beside the forecasts, with a short timeout of its own.
        with ThreadPoolExecutor(max_workers=1) as pool:
            zone = pool.submit(self._time_zone, origin)
            forecasts = self._forecasts(samples, grid, departure, longest)
            time_zone = zone.result()

        routes = tuple(
            _planned_route(letter, geometry, route_samples, forecasts, request.load_lb)
            for letter, geometry, route_samples in zip(
                ROUTE_LETTERS, geometries, samples, strict=False
            )
        )
        ranked = rank_routes(routes)

        return Plan(
            request=request,
            origin=origin,
            destination=destination,
            routes=routes,
            ranked_ids=tuple(route.id for route in ranked),
            recommendation_reason=recommendation_reason(
                ranked[0], ranked[1] if len(ranked) > 1 else None
            ),
            heatmap=hourly_levels(grid, forecasts.at_cell, floor_hour(departure), request.load_lb),
            data_sources=(self._router.source, self._geocoder.source, self._weather.source),
            notices=tuple(n for n in (self._router.notice, *notices) if n),
            time_zone=time_zone,
        )

    def _time_zone(self, origin: Place) -> str | None:
        """Only used to show times, so a failure never fails the plan."""
        try:
            return self._weather.time_zone(origin.position)
        except ProviderError as exc:
            logger.warning("No time zone for the origin: %s", exc)
            return None

    def _geocode(self, origin: str, destination: str) -> tuple[Place, Place]:
        with ThreadPoolExecutor(max_workers=2) as pool:
            found = [pool.submit(self._geocoder.geocode, query) for query in (origin, destination)]
            return found[0].result(), found[1].result()

    def _find_routes(
        self, origin: Place, destination: Place, departure: datetime, load_lb: int
    ) -> tuple[list[RouteGeometry], list[str]]:
        ask = partial(
            self._router.routes,
            origin.position,
            destination.position,
            departure=departure,
            gross_weight_lb=load_lb + self._tare_weight_lb,
        )
        found = ask(alternatives=MAX_ROUTES - 1)
        fastest = min(found, key=lambda route: route.duration_seconds)
        kept = [found[0]]
        for candidate in found[1:]:
            if len(kept) < MAX_ROUTES and is_distinct(candidate, kept, fastest.duration_seconds):
                kept.append(candidate)

        for via in via_points(origin.position, destination.position, fastest):
            if len(kept) == MAX_ROUTES:
                break
            try:
                candidate = ask(via=via)[0]
            except NoRouteFound:
                continue
            except ProviderBusy as exc:
                logger.warning("Stopped looking for more routes: %s", exc)
                break
            except ProviderError as exc:
                logger.warning("Skipped a via-point route: %s", exc)
                continue
            if is_distinct(candidate, kept, fastest.duration_seconds):
                kept.append(candidate)

        notices = []
        if len(kept) < MAX_ROUTES:
            count = "one route" if len(kept) == 1 else f"{len(kept)} distinct routes"
            notices.append(f"Only {count} could be found between these places.")
        return kept, notices

    def _forecasts(
        self,
        samples: Sequence[Sequence[Sample]],
        grid: HeatmapGrid,
        departure: datetime,
        longest_seconds: float,
    ) -> Forecasts:
        positions = [sample.position for route in samples for sample in route]
        step = checkpoint_forecast_step(positions)
        locations = list(
            dict.fromkeys(
                [snap(p, step) for p in positions]
                + [snap(c, FORECAST_STEP_DEG) for c in grid.corridor_cells]
            )
        )
        first_day, last_day = forecast_days(departure, longest_seconds)
        series = self._weather.hourly(locations, first_day, last_day)
        return Forecasts(step, dict(zip(locations, series, strict=True)))


@dataclass(frozen=True)
class Forecasts:
    """Forecast series keyed by rounded location, with lookups for checkpoints and cells."""

    checkpoint_step: float
    series: dict[LatLng, HourlySeries]

    def at_checkpoint(self, position: LatLng, moment: datetime) -> Weather:
        return self._at(snap(position, self.checkpoint_step), moment)

    def at_cell(self, centre: LatLng, moment: datetime) -> Weather:
        return self._at(snap(centre, FORECAST_STEP_DEG), moment)

    def _at(self, location: LatLng, moment: datetime) -> Weather:
        try:
            return self.series[location].at(moment)
        except ValueError as exc:  # the provider returned less than was asked for
            raise ProviderError("the weather service", str(exc)) from exc


def _planned_route(
    letter: str,
    geometry: RouteGeometry,
    samples: Sequence[Sample],
    forecasts: Forecasts,
    load_lb: int,
) -> PlannedRoute:
    checkpoints = []
    for index, sample in enumerate(samples):
        weather = forecasts.at_checkpoint(sample.position, sample.eta)
        level, reasons = classify(weather, load_lb)
        checkpoints.append(
            Checkpoint(
                index=index,
                mile=sample.mile,
                position=sample.position,
                eta=sample.eta,
                weather=weather,
                level=level,
                reasons=reasons,
            )
        )
    return PlannedRoute(
        id=letter.lower(),
        name=f"Route {letter}",
        geometry=geometry,
        checkpoints=tuple(checkpoints),
        summary=summarize(checkpoints),
    )


def snap(point: LatLng, step: float) -> LatLng:
    """Rounds a point to a grid of `step` degrees."""
    return (round(round(point[0] / step) * step, 4), round(round(point[1] / step) * step, 4))


def checkpoint_forecast_step(positions: Sequence[LatLng]) -> float:
    """0.05°, doubled until the checkpoints need at most MAX_CHECKPOINT_LOCATIONS forecasts."""
    step = FORECAST_STEP_DEG
    while len({snap(p, step) for p in positions}) > MAX_CHECKPOINT_LOCATIONS:
        step *= 2
    return step


def floor_hour(moment: datetime) -> datetime:
    return moment.replace(minute=0, second=0, microsecond=0)


def forecast_days(departure: datetime, longest_seconds: float) -> tuple[date, date]:
    """
    Whole UTC days covering every checkpoint ETA and the 49 heatmap hours. Each hour needs the
    reading at its end (see `open_meteo.parse_series`), so the last day includes that reading.
    """
    first_hour = floor_hour(departure)
    last_needed = max(
        departure + timedelta(seconds=longest_seconds),
        first_hour + timedelta(hours=HOURS - 1),
    )
    return first_hour.date(), (floor_hour(last_needed) + timedelta(hours=1)).date()

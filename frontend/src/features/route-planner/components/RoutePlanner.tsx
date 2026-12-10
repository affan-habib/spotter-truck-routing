"use client";

import dynamic from "next/dynamic";
import { Suspense, useCallback, useState } from "react";
import type { PlanRequest, Weather } from "../api/types";
import { useKeyboardShortcuts, useShortcutsEnabled, type ShortcutHandlers } from "../hooks/useKeyboardShortcuts";
import { usePlanRoutes } from "../hooks/usePlanRoutes";
import { useTrip } from "../hooks/useTrip";
import { useTripForm } from "../hooks/useTripForm";
import { focusMap, MAP_ID, MAP_PANEL_ID, scrollToMap } from "../lib/mapPanel";
import { heatmapFrame } from "../lib/playback";
import { CheckpointList } from "./CheckpointList";
import { MapControls } from "./MapControls";
import { PlanAlert } from "./PlanAlert";
import { DataSources, PlanNotices } from "./PlanNotes";
import { PlannerForm, PlannerFormSkeleton } from "./PlannerForm";
import { PlannerHeader } from "./PlannerHeader";
import { PlaybackBar } from "./PlaybackBar";
import { ResultsSkeleton } from "./ResultsSkeleton";
import { RouteList } from "./RouteList";
import { RouteSwitcher } from "./RouteSwitcher";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { TripSummary } from "./TripSummary";
import { TruckPanel } from "./TruckPanel";

const RouteMap = dynamic(() => import("./RouteMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-neutral-200 motion-safe:animate-pulse" />,
});

const SLOW_MESSAGE = "Still working. After a quiet spell the planning service can take up to a minute to answer.";
const WIND_ARROW_MPH = 10;

function goToMap() {
  scrollToMap();
  focusMap();
}

/** The whole page: the trip, its routes, the map with playback, and the current checkpoint. */
export function RoutePlanner() {
  const { plan, pending, slow, error, submit, retry } = usePlanRoutes();
  const { selectedId, select, viewRequest, showAllRoutes, zone, tracks, track, truck, maxHour, playback, goToCheckpoint } =
    useTrip(plan);
  const { open: formOpen, editing, setEditing, editPlace, panelRef, formRef, headingRef, originRef, destinationRef } =
    useTripForm(plan);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [routesInView, setRoutesInView] = useState(true);

  const { seek } = playback;
  const handleSubmit = useCallback((req: PlanRequest) => {
    seek(0);
    void submit(req);
  }, [submit, seek]);
  const handleRetry = useCallback(() => {
    seek(0);
    retry();
  }, [retry, seek]);

  const [helpOpen, setHelpOpen] = useState(false);
  const [shortcutsEnabled, setShortcutsEnabled] = useShortcutsEnabled();
  const selectRank = (i: number) => (tracks[i] ? select(tracks[i].route.id) : false);
  const shortcuts: ShortcutHandlers = {
    "?": () => setHelpOpen(true),
    "/": () => editPlace("origin"),
    "1": () => selectRank(0),
    "2": () => selectRank(1),
    "3": () => selectRank(2),
    "[": () => (plan ? seek(playback.hour - 1) : false),
    "]": () => (plan ? seek(playback.hour + 1) : false),
    p: () => (plan ? (playback.playing ? playback.pause() : playback.play()) : false),
    h: () => (plan ? setShowHeatmap(!showHeatmap) : false),
    f: () => {
      if (!plan) return false;
      showAllRoutes();
      scrollToMap();
    },
    m: goToMap,
  };
  useKeyboardShortcuts(shortcuts, shortcutsEnabled);

  const recommended = plan?.routes.find((r) => r.id === plan.recommended_route_id);
  const status = pending
    ? slow ? SLOW_MESSAGE : "Planning routes…"
    : !error && plan && recommended
      ? `${plan.routes.length} ${plan.routes.length === 1 ? "route" : "routes"} found. ${recommended.name} is recommended.`
      : "";
  const dimmed = pending ? "opacity-60 transition-opacity motion-reduce:transition-none" : "";
  const everyRouteHasNoTravel = plan?.routes.every((r) => r.summary.miles_by_level.no_travel > 0) ?? false;

  return (
    <div className="flex min-h-dvh flex-col bg-white text-ink lg:h-dvh">
      <a href={`#${MAP_ID}`} onClick={(e) => { e.preventDefault(); goToMap(); }}
        className="sr-only z-[2000] rounded-lg bg-white px-3 py-2 text-sm font-medium text-ink shadow focus:not-sr-only focus:absolute focus:left-2 focus:top-2">
        Skip to map
      </a>

      <PlannerHeader zone={zone} onShowShortcuts={() => setHelpOpen(true)} />

      {/* One set of components for every screen size (ADR-0010). Large screens show three
          columns that scroll on their own. Small screens stack everything in one scrolling page:
          `contents` dissolves the left column, so the map and the truck can sit between the trip
          and the route cards. */}
      <main className={`relative flex flex-1 flex-col lg:grid lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]
        ${plan ? "lg:grid-cols-[300px_minmax(0,1fr)_280px] xl:grid-cols-[360px_minmax(0,1fr)_320px]" : "lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]"}`}>
        <div className="contents lg:relative lg:col-start-1 lg:row-start-1 lg:block lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:border-r lg:border-neutral-200">
          <section id="trip-planner" aria-label="Trip planner" ref={panelRef}
            className="relative order-1 flex flex-col gap-4 border-neutral-200 p-4 lg:border-b lg:p-5">
            {plan && zone && (
              <div className={dimmed}>
                <TripSummary plan={plan} zone={zone} editing={editing} onEditingChange={setEditing} onEditPlace={editPlace}
                  headingRef={headingRef} />
                <p className="mt-2 text-xs text-neutral-600 md:hidden">
                  Times in {zone.label} ({zone.isOrigin ? "origin" : "your time zone"})
                </p>
              </div>
            )}
            <div id="trip-form" ref={formRef} hidden={!formOpen} className="mx-auto w-full max-w-xl lg:max-w-none">
              <Suspense fallback={<PlannerFormSkeleton />}>
                <PlannerForm pending={pending} onSubmit={handleSubmit} originRef={originRef} destinationRef={destinationRef} />
              </Suspense>
            </div>
            {slow && (
              <p aria-hidden className="mx-auto w-full max-w-xl rounded-xl bg-neutral-100 px-4 py-3 text-sm leading-normal text-ink lg:max-w-none">
                {SLOW_MESSAGE}
              </p>
            )}
            {error && <PlanAlert error={error} onRetry={handleRetry} />}
            {!plan && !pending && !error && (
              <p className="mx-auto w-full max-w-xl text-sm leading-normal text-neutral-600 lg:max-w-none">
                You get up to three routes, rated for the weather at the hour you reach each point.
              </p>
            )}
          </section>

          {plan && selectedId && zone ? (
            <div className={`relative order-5 space-y-4 p-4 lg:p-5 ${dimmed}`}>
              <RouteList tracks={tracks} recommendedId={plan.recommended_route_id}
                selectedId={selectedId} timeZone={zone.id} onSelect={select} />
              <DataSources sources={plan.data_sources} />
            </div>
          ) : (
            pending && <ResultsSkeleton />
          )}
        </div>

        {plan && selectedId && (
          <div className={`order-2 px-4 pb-4 lg:hidden ${dimmed}`}>
            <RouteSwitcher routes={tracks.map((t) => t.route)} recommendedId={plan.recommended_route_id} selectedId={selectedId} onSelect={select} />
          </div>
        )}

        <section id={MAP_PANEL_ID} aria-label="Map"
          className="relative order-3 flex min-h-0 scroll-mt-2 flex-col lg:col-start-2 lg:row-start-1">
          {plan && (everyRouteHasNoTravel || plan.notices.length > 0) && (
            <div className="space-y-2 p-3">
              {everyRouteHasNoTravel && (
                <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-950">
                  Every route crosses <strong>No Travel</strong> conditions at this departure time. Consider a later departure.
                </p>
              )}
              <PlanNotices notices={plan.notices} />
            </div>
          )}
          <div className="relative isolate h-[44svh] min-h-72 lg:h-auto lg:min-h-0 lg:flex-1">
            <RouteMap plan={plan} selectedId={selectedId} onSelect={select} timeZone={zone?.id ?? "UTC"} showHeatmap={showHeatmap}
              heatmapFrame={plan && track ? heatmapFrame(track.departureMs, playback.hour, plan.heatmap.hours) : 0}
              truck={truck && { position: truck.position, facing: truck.facing, level: truck.checkpoint.risk_level, windFrom: windArrow(truck.checkpoint.weather) }}
              followTruck={playback.playing} viewRequest={viewRequest} onRoutesInViewChange={setRoutesInView} />
            {plan && (
              <MapControls showHeatmap={showHeatmap} onShowHeatmapChange={setShowHeatmap} routesInView={routesInView}
                onShowAllRoutes={showAllRoutes} />
            )}
            {pending && (
              <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-[1000] -translate-x-1/2 -translate-y-1/2
                rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white shadow-lg">
                Planning routes…
              </div>
            )}
          </div>
          {track && truck && zone && (
            <PlaybackBar track={track} truck={truck} zone={zone} maxHour={maxHour} playing={playback.playing}
              onPlay={playback.play} onPause={playback.pause} onSeek={playback.seek}
              speed={playback.speed} onSpeedChange={playback.setSpeed} />
          )}
        </section>

        {plan && track && truck && zone && (
          <div className={`relative order-4 border-y border-neutral-200 bg-white lg:col-start-3 lg:row-start-1 lg:flex
            lg:min-h-0 lg:flex-col lg:overflow-y-auto lg:border-y-0 lg:border-l ${dimmed}`}>
            <TruckPanel plan={plan} track={track} truck={truck} zone={zone} playing={playback.playing} />
            <CheckpointList route={track.route} currentIndex={truck.checkpoint.index} timeZone={zone.id} onGoTo={goToCheckpoint} />
          </div>
        )}
      </main>

      {/* The header has no room for this on small screens. Without it, shortcuts that were turned
          off could not be turned on again there, since "?" is off too. */}
      <footer className="border-t border-neutral-200 p-2 text-center lg:hidden">
        <button type="button" onClick={() => setHelpOpen(true)}
          className="min-h-11 rounded-full px-4 text-sm font-medium text-neutral-600 hover:bg-neutral-100 focus-ring">
          Keyboard shortcuts
        </button>
      </footer>

      <p role="status" className="sr-only">{status}</p>
      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)}
        enabled={shortcutsEnabled} onEnabledChange={setShortcutsEnabled} />
    </div>
  );
}

/** The direction for the map's wind arrow. A light breeze has none: it changes nothing for a truck. */
function windArrow({ wind_mph, wind_from_degrees }: Weather): number | null {
  return wind_mph >= WIND_ARROW_MPH ? (wind_from_degrees ?? null) : null;
}

"use client";

import dynamic from "next/dynamic";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Checkpoint, LatLng, PlanRequest, PlanResponse, Weather } from "../api/types";
import { useKeyboardShortcuts, useShortcutsEnabled, type ShortcutHandlers } from "../hooks/useKeyboardShortcuts";
import { usePlanRoutes, type PlanFailure } from "../hooks/usePlanRoutes";
import { useTripPlayback } from "../hooks/useTripPlayback";
import { isCompactLayout } from "../lib/layout";
import { scrollBehavior } from "../lib/motion";
import { buildTrack, heatmapFrame, truckAt } from "../lib/playback";
import { tripZone } from "../lib/tripTime";
import { CheckpointList } from "./CheckpointList";
import { DataSources, PlanNotices } from "./PlanNotes";
import { PlannerForm, PlannerFormSkeleton } from "./PlannerForm";
import { PlaybackBar } from "./PlaybackBar";
import { RiskLegend } from "./RiskLegend";
import type { MapViewRequest } from "./RouteMap";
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
const MAP_ID = "route-map"; // set on the Leaflet container by RouteMap

const WIND_ARROW_MPH = 10;

type ViewRequestInput = { kind: "fit-routes" } | { kind: "show-point"; point: LatLng };

/** Focuses (and on small screens scrolls to) the map. */
function goToMap({ focus }: { focus: boolean }) {
  if (isCompactLayout()) {
    document.getElementById("map-panel")?.scrollIntoView({ block: "start", behavior: scrollBehavior() });
  }
  if (focus) document.getElementById(MAP_ID)?.focus({ preventScroll: true });
}

export function RoutePlanner() {
  const { plan, pending, slow, error, submit, retry } = usePlanRoutes();

  // Selection and map requests are stored with the plan they belong to: a new plan falls back
  // to its recommendation and never replays a request made for an earlier plan.
  const [selection, setSelection] = useState<{ plan: PlanResponse; id: string } | null>(null);
  const selectedId = plan ? (selection?.plan === plan ? selection.id : plan.recommended_route_id) : null;
  const select = useCallback((id: string) => {
    if (plan) setSelection({ plan, id });
  }, [plan]);

  const [view, setView] = useState<{ plan: PlanResponse; request: MapViewRequest } | null>(null);
  const viewRequest = view && view.plan === plan ? view.request : null;
  const nonceRef = useRef(0);
  const requestView = useCallback((request: ViewRequestInput) => {
    if (!plan) return;
    nonceRef.current += 1;
    setView({ plan, request: { ...request, nonce: nonceRef.current } });
  }, [plan]);

  // ---------- the trip, derived from the plan ----------

  const zone = useMemo(() => (plan ? tripZone(plan.time_zone) : null), [plan]);
  /** Every route prepared for playback, best first. */
  const tracks = useMemo(
    () => (plan ? [...plan.routes].sort((a, b) => a.rank - b.rank).map((r) => buildTrack(r, plan.departure_time)) : []),
    [plan],
  );
  const rankedRoutes = useMemo(() => tracks.map((track) => track.route), [tracks]);
  const track = tracks.find((t) => t.route.id === selectedId) ?? null;

  const maxHour = plan ? plan.heatmap.hours - 1 : 0;
  const { hour, playing, speed, setSpeed, play, pause, seek } = useTripPlayback(
    track ? Math.min(track.arrivalHour, maxHour) : 0,
    maxHour,
  );
  const truck = track ? truckAt(track, hour) : null;
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [routesInView, setRoutesInView] = useState(true);

  // ---------- the trip form: open until there is a plan, then folded into the trip summary ----------

  // Stored with the plan being edited, like the selection, so a new plan folds the form away.
  const [editedPlan, setEditedPlan] = useState<PlanResponse | null>(null);
  const editing = plan !== null && editedPlan === plan;
  const setEditing = (next: boolean) => setEditedPlan(next ? plan : null);
  const formOpen = !plan || editing;
  const formRef = useRef<HTMLDivElement | null>(null);
  const tripPanelRef = useRef<HTMLDivElement | null>(null);
  const tripHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const originInput = useRef<HTMLInputElement | null>(null);
  const destinationInput = useRef<HTMLInputElement | null>(null);
  const setOriginInput = useCallback((el: HTMLInputElement | null) => {
    originInput.current = el;
  }, []);
  const setDestinationInput = useCallback((el: HTMLInputElement | null) => {
    destinationInput.current = el;
  }, []);
  const editPlace = (place: "origin" | "destination") => {
    setEditing(true);
    // The form may only become visible with the next render.
    requestAnimationFrame(() => {
      const input = (place === "origin" ? originInput : destinationInput).current;
      input?.focus();
      input?.select();
    });
  };

  const handleSubmit = useCallback((req: PlanRequest) => {
    seek(0);
    void submit(req);
  }, [submit, seek]);
  const handleRetry = useCallback(() => {
    seek(0);
    retry();
  }, [retry, seek]);

  // A new plan folds the form away, and with it the button that was just pressed. Bring the
  // results into view, and move focus to them unless the viewer has moved on to something else.
  useEffect(() => {
    if (!plan) return;
    if (isCompactLayout()) tripPanelRef.current?.scrollIntoView({ block: "start", behavior: scrollBehavior() });
    const focused = document.activeElement;
    if (!focused || focused === document.body || formRef.current?.contains(focused)) {
      tripHeadingRef.current?.focus({ preventScroll: true });
    }
  }, [plan]);

  /** Moves the truck, and with it everything on screen, to a checkpoint. */
  const goToCheckpoint = useCallback((cp: Checkpoint) => {
    if (!plan) return;
    seek((Date.parse(cp.eta) - Date.parse(plan.departure_time)) / 3_600_000);
    requestView({ kind: "show-point", point: [cp.lat, cp.lng] });
    if (isCompactLayout()) goToMap({ focus: false });
  }, [plan, seek, requestView]);

  // ---------- keyboard shortcuts ----------

  const [helpOpen, setHelpOpen] = useState(false);
  const [shortcutsEnabled, setShortcutsEnabled] = useShortcutsEnabled();
  const selectRank = (i: number) => {
    const route = rankedRoutes[i];
    if (!route) return false;
    select(route.id);
  };
  const shortcuts: ShortcutHandlers = {
    "?": () => setHelpOpen(true),
    "/": () => editPlace("origin"),
    "1": () => selectRank(0),
    "2": () => selectRank(1),
    "3": () => selectRank(2),
    "[": () => (plan ? seek(hour - 1) : false),
    "]": () => (plan ? seek(hour + 1) : false),
    p: () => (plan ? (playing ? pause() : play()) : false),
    h: () => (plan ? setShowHeatmap(!showHeatmap) : false),
    f: () => {
      if (!plan) return false;
      requestView({ kind: "fit-routes" });
      goToMap({ focus: false });
    },
    m: () => goToMap({ focus: true }),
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
      <a href={`#${MAP_ID}`} onClick={(e) => { e.preventDefault(); goToMap({ focus: true }); }}
        className="sr-only z-[2000] rounded-lg bg-white px-3 py-2 text-sm font-medium text-ink shadow focus:not-sr-only focus:absolute focus:left-2 focus:top-2">
        Skip to map
      </a>

      <header className="flex min-h-14 items-center justify-between gap-3 bg-ink px-4 text-white sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
            strokeLinejoin="round" aria-hidden className="shrink-0">
            <path d="M1 6h14v10H1zM15 9h4l4 4v3h-8" />
            <circle cx="6" cy="17.5" r="2" fill="#0b0f17" />
            <circle cx="18" cy="17.5" r="2" fill="#0b0f17" />
          </svg>
          <h1 className="truncate text-lg font-bold tracking-tight">Weather-Aware Truck Routing</h1>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          {zone && (
            <p className="hidden text-sm text-neutral-300 md:block">
              Times in {zone.label} ({zone.isOrigin ? "origin" : "your time zone"})
            </p>
          )}
          <button type="button" onClick={() => setHelpOpen(true)} aria-keyshortcuts="?"
            className="hidden min-h-9 items-center gap-2 rounded-full bg-neutral-800 px-3.5 text-sm font-medium hover:bg-neutral-700 focus-ring lg:inline-flex">
            Keyboard shortcuts
            <kbd className="rounded bg-neutral-700 px-1.5 font-mono text-xs">?</kbd>
          </button>
        </div>
      </header>

      {/* One set of components for every screen size (ADR-0010). Large screens show three
          columns that scroll on their own. Small screens stack everything in one scrolling page:
          `contents` dissolves the left column, so the map and the truck can sit between the trip
          and the route cards. */}
      <main className={`relative flex flex-1 flex-col lg:grid lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]
        ${plan ? "lg:grid-cols-[300px_minmax(0,1fr)_280px] xl:grid-cols-[360px_minmax(0,1fr)_320px]" : "lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]"}`}>
        <div className="contents lg:relative lg:col-start-1 lg:row-start-1 lg:block lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:border-r lg:border-neutral-200">
          <section id="trip-planner" aria-label="Trip planner" ref={tripPanelRef}
            className="relative order-1 flex flex-col gap-4 border-neutral-200 p-4 lg:border-b lg:p-5">
            {plan && zone && (
              <div className={dimmed}>
                <TripSummary plan={plan} zone={zone} editing={editing} onEditingChange={setEditing} onEditPlace={editPlace}
                  headingRef={tripHeadingRef} />
                <p className="mt-2 text-xs text-neutral-600 md:hidden">
                  Times in {zone.label} ({zone.isOrigin ? "origin" : "your time zone"})
                </p>
              </div>
            )}
            <div id="trip-form" ref={formRef} hidden={!formOpen} className="mx-auto w-full max-w-xl lg:max-w-none">
              <Suspense fallback={<PlannerFormSkeleton />}>
                <PlannerForm pending={pending} onSubmit={handleSubmit} originRef={setOriginInput} destinationRef={setDestinationInput} />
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
            <RouteSwitcher routes={rankedRoutes} recommendedId={plan.recommended_route_id} selectedId={selectedId} onSelect={select} />
          </div>
        )}

        <section id="map-panel" aria-label="Map"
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
              heatmapFrame={plan && track ? heatmapFrame(track.departureMs, hour, plan.heatmap.hours) : 0}
              truck={truck && { position: truck.position, facing: truck.facing, level: truck.checkpoint.risk_level, windFrom: windArrow(truck.checkpoint.weather) }}
              followTruck={playing} viewRequest={viewRequest} onRoutesInViewChange={setRoutesInView} />
            {plan && (
              <>
                <div className="absolute left-3 top-3 z-[1000] flex flex-wrap gap-2">
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-white px-4 text-sm font-medium text-ink shadow-md
                    hover:bg-neutral-100 has-focus-visible:ring-2 has-focus-visible:ring-blue-600">
                    <input type="checkbox" checked={showHeatmap} onChange={(e) => setShowHeatmap(e.target.checked)}
                      aria-keyshortcuts="H" className="size-4 accent-ink outline-none" />
                    Weather heatmap
                  </label>
                  {!routesInView && (
                    <button type="button" aria-keyshortcuts="F"
                      onClick={() => {
                        requestView({ kind: "fit-routes" });
                        // The button goes away once the routes are in view, so move focus off it.
                        document.getElementById(MAP_ID)?.focus({ preventScroll: true });
                      }}
                      className="min-h-11 rounded-full bg-white px-4 text-sm font-medium text-ink shadow-md hover:bg-neutral-100 focus-ring">
                      Show all routes
                    </button>
                  )}
                </div>
                <RiskLegend className="pointer-events-none absolute right-3 top-3 z-[1000] space-y-1 rounded-xl bg-white/95 px-3 py-2.5 shadow-md max-sm:hidden" />
              </>
            )}
            {pending && (
              <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-[1000] -translate-x-1/2 -translate-y-1/2
                rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white shadow-lg">
                Planning routes…
              </div>
            )}
          </div>
          {track && truck && zone && (
            <PlaybackBar track={track} truck={truck} zone={zone} maxHour={maxHour} playing={playing} onPlay={play} onPause={pause}
              onSeek={seek} speed={speed} onSpeedChange={setSpeed} />
          )}
        </section>

        {plan && track && truck && zone && (
          <div className={`relative order-4 border-y border-neutral-200 bg-white lg:col-start-3 lg:row-start-1 lg:flex
            lg:min-h-0 lg:flex-col lg:overflow-y-auto lg:border-y-0 lg:border-l ${dimmed}`}>
            <TruckPanel plan={plan} track={track} truck={truck} zone={zone} playing={playing} />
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

/** Scrolls itself into view: on a phone it appears below the button that was just pressed. */
function PlanAlert({ error, onRetry }: { error: PlanFailure; onRetry: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
  }, [error]);
  return (
    <div ref={ref} role="alert"
      className="mx-auto flex w-full max-w-xl scroll-m-4 items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900 lg:max-w-none">
      <p>{error.message}</p>
      {error.retryable && (
        <button type="button" onClick={onRetry}
          className="min-h-10 shrink-0 rounded-full bg-red-900 px-4 text-sm font-medium text-white hover:bg-red-800 focus-ring">
          Try again
        </button>
      )}
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div className="order-2 space-y-2 p-4 lg:p-5" aria-hidden>
      <div className="h-6 w-40 rounded bg-neutral-200 motion-safe:animate-pulse" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-32 rounded-xl bg-neutral-100 motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

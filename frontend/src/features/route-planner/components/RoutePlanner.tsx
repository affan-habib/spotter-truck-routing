"use client";

import dynamic from "next/dynamic";
import { Suspense, useCallback, useMemo, useRef, useState } from "react";
import { isDemoMode } from "../api/client";
import type { PlanRequest, PlanResponse } from "../api/types";
import { useForecastPlayback } from "../hooks/useForecastPlayback";
import { useKeyboardShortcuts, useShortcutsEnabled, type ShortcutHandlers } from "../hooks/useKeyboardShortcuts";
import { usePlanRoutes } from "../hooks/usePlanRoutes";
import { ForecastPanel } from "./ForecastPanel";
import { PlannerForm, PlannerFormSkeleton } from "./PlannerForm";
import type { MapInsets, MapViewRequest } from "./RouteMap";
import { RouteList } from "./RouteList";
import { RouteSwitcher } from "./RouteSwitcher";
import { ShortcutsDialog } from "./ShortcutsDialog";

const RouteMap = dynamic(() => import("./RouteMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-slate-200 motion-safe:animate-pulse" />,
});

const MAP_ID = "route-map"; // set on the Leaflet container by RouteMap
const COMPACT_LAYOUT = "(max-width: 1023.98px)"; // below Tailwind's lg breakpoint

type Panel = "planner" | "map";
type ViewRequestInput = { kind: "fit-routes" } | { kind: "checkpoint"; routeId: string; index: number };

function focusSoon(get: () => HTMLElement | null, selectText = false) {
  // After a panel switch the target only becomes visible on the next frame.
  requestAnimationFrame(() => {
    const el = get();
    el?.focus();
    if (selectText && el instanceof HTMLInputElement) el.select();
  });
}

const isCompactLayout = () => window.matchMedia(COMPACT_LAYOUT).matches;
const getMap = () => document.getElementById(MAP_ID);

export function RoutePlanner() {
  const { result, pending, error, submit, retry } = usePlanRoutes();
  const plan = result?.plan ?? null;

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

  const [forecastHour, setForecastHour] = useState(0);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const maxHour = plan ? plan.heatmap.hours - 1 : 0;
  const { playing, setPlaying } = useForecastPlayback(maxHour, setForecastHour, plan !== null && showHeatmap);

  /** Which view fills the screen on small screens; both are visible on large screens. */
  const [panel, setPanel] = useState<Panel>("planner");
  const [helpOpen, setHelpOpen] = useState(false);
  const [shortcutsEnabled, setShortcutsEnabled] = useShortcutsEnabled();
  const originInput = useRef<HTMLInputElement | null>(null);
  const setOriginInput = useCallback((el: HTMLInputElement | null) => {
    originInput.current = el;
  }, []);

  // Overlays cover the top and bottom of the map. They are measured when the map fits the
  // routes rather than kept in state, so the first fit for a new plan already sees them.
  const mapPanelRef = useRef<HTMLElement | null>(null);
  const topOverlayRef = useRef<HTMLDivElement | null>(null);
  const bottomOverlayRef = useRef<HTMLDivElement | null>(null);
  const getMapInsets = useCallback((): MapInsets => {
    const panel = mapPanelRef.current?.getBoundingClientRect();
    if (!panel) return { top: 0, bottom: 0 };
    const top = topOverlayRef.current?.getBoundingClientRect();
    const bottom = bottomOverlayRef.current?.getBoundingClientRect();
    return {
      top: top?.height ? top.bottom - panel.top : 0,
      bottom: bottom?.height ? panel.bottom - bottom.top : 0,
    };
  }, []);

  const handleSubmit = useCallback((req: PlanRequest) => {
    setForecastHour(0);
    setPlaying(false);
    void submit(req);
  }, [submit, setPlaying]);

  const showMap = useCallback(() => {
    setPanel("map");
    if (isCompactLayout()) focusSoon(getMap);
  }, []);

  const showCheckpoint = useCallback((routeId: string, index: number) => {
    requestView({ kind: "checkpoint", routeId, index });
    showMap();
  }, [requestView, showMap]);

  const changeHeatmap = useCallback((show: boolean) => {
    setShowHeatmap(show);
    if (!show) setPlaying(false);
  }, [setPlaying]);

  const changeHour = useCallback((hour: number) => {
    setPlaying(false);
    setForecastHour(Math.max(0, Math.min(maxHour, hour)));
  }, [maxHour, setPlaying]);

  const ranked = useMemo(() => (plan ? [...plan.routes].sort((a, b) => a.rank - b.rank) : []), [plan]);
  const selectRank = (i: number) => {
    const route = ranked[i];
    if (!route) return false;
    select(route.id);
  };

  const shortcuts: ShortcutHandlers = {
    "?": () => setHelpOpen(true),
    "/": () => {
      setPanel("planner");
      focusSoon(() => originInput.current, true);
    },
    "1": () => selectRank(0),
    "2": () => selectRank(1),
    "3": () => selectRank(2),
    // Like the slider, the hour keys only apply while the heatmap is shown.
    "[": () => (plan && showHeatmap ? changeHour(forecastHour - 1) : false),
    "]": () => (plan && showHeatmap ? changeHour(forecastHour + 1) : false),
    p: () => (plan && showHeatmap ? setPlaying(!playing) : false),
    h: () => (plan ? changeHeatmap(!showHeatmap) : false),
    f: () => {
      if (!plan) return false;
      requestView({ kind: "fit-routes" });
      setPanel("map");
    },
    m: () => {
      setPanel("map");
      focusSoon(getMap);
    },
  };
  useKeyboardShortcuts(shortcuts, shortcutsEnabled);

  const recommended = plan?.routes.find((r) => r.id === plan.recommended_route_id);
  const status = pending
    ? "Planning routes…"
    : !error && plan && recommended
      ? `${plan.routes.length} routes found. ${recommended.name} is recommended.`
      : "";

  return (
    <div className="flex h-dvh flex-col bg-slate-50">
      <a href={`#${MAP_ID}`} onClick={(e) => { e.preventDefault(); setPanel("map"); focusSoon(getMap); }}
        className="sr-only z-[2000] rounded-md bg-white px-3 py-2 text-sm font-medium text-sky-800 shadow focus:not-sr-only focus:absolute focus:left-2 focus:top-2">
        Skip to map
      </a>

      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 sm:py-3">
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg">Weather-Aware Truck Routing</h1>
          <p className="hidden text-xs text-slate-600 sm:block">
            Compare three routes by the weather at your arrival times, your load weight and travel time.
          </p>
        </div>
        <button type="button" onClick={() => setHelpOpen(true)} aria-keyshortcuts="?"
          className="hidden min-h-9 shrink-0 items-center gap-2 rounded-md border border-slate-300 px-3 text-sm text-slate-700
            hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 sm:inline-flex">
          Keyboard shortcuts
          <kbd className="rounded border border-slate-300 bg-slate-50 px-1 font-mono text-xs">?</kbd>
        </button>
      </header>

      <div role="group" aria-label="View" className="flex gap-1 border-b border-slate-200 bg-white p-1.5 lg:hidden">
        {([["planner", "Trip and routes"], ["map", "Map"]] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={panel === value}
            aria-controls={value === "planner" ? "trip-planner" : "map-panel"}
            onClick={() => (value === "map" ? showMap() : setPanel("planner"))}
            className={`min-h-10 flex-1 rounded-md text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600
              ${panel === value ? "bg-sky-700 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
            {label}
          </button>
        ))}
      </div>

      {/* Small screens stack both views in one cell and hide the inactive one with `invisible`,
          which keeps the map's size stable and removes the hidden view from focus order.
          Both panels are positioned so visually hidden (absolute) text stays inside them
          instead of stretching the page. */}
      <main className="grid min-h-0 flex-1 lg:grid-cols-[400px_1fr]">
        <section id="trip-planner" aria-label="Trip planner"
          className={`relative col-start-1 row-start-1 min-h-0 overflow-y-auto overscroll-contain bg-slate-50 lg:border-r lg:border-slate-200
            ${panel === "map" ? "max-lg:invisible" : ""}`}>
          <div className="mx-auto max-w-xl space-y-5 p-4 sm:p-5 lg:max-w-none">
            {isDemoMode && (
              <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Demo data: the backend is not connected, so routes and weather are simulated.
              </p>
            )}
            <Suspense fallback={<PlannerFormSkeleton />}>
              <PlannerForm pending={pending} onSubmit={handleSubmit} originRef={setOriginInput} />
            </Suspense>
            {error && (
              <div role="alert" className="flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                <p>{error}</p>
                <button type="button" onClick={retry}
                  className="min-h-8 shrink-0 rounded-md border border-red-300 bg-white px-2.5 text-xs font-medium text-red-800 hover:bg-red-100
                    focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600">
                  Try again
                </button>
              </div>
            )}
            {plan && selectedId ? (
              <div className={pending ? "opacity-60 transition-opacity" : undefined}>
                <RouteList routes={plan.routes} recommendedId={plan.recommended_route_id}
                  recommendationReason={plan.recommendation_reason} selectedId={selectedId} onSelect={select}
                  onShowCheckpoint={showCheckpoint} onShowMap={showMap} />
              </div>
            ) : pending ? (
              <ResultsSkeleton />
            ) : (
              !error && (
                <p className="text-sm text-slate-600">
                  Enter a trip and choose <span className="font-medium">Plan routes</span> to compare three options.
                </p>
              )
            )}
          </div>
        </section>

        <section id="map-panel" ref={mapPanelRef} aria-label="Map"
          className={`relative col-start-1 row-start-1 min-h-0 lg:col-start-2 ${panel === "planner" ? "max-lg:invisible" : ""}`}>
          <RouteMap plan={plan} selectedId={selectedId} onSelect={select} forecastHour={forecastHour}
            showHeatmap={showHeatmap} viewRequest={viewRequest} getInsets={getMapInsets} />

          {plan && selectedId && (
            <div ref={topOverlayRef} className="absolute left-14 right-3 top-3 z-[1000] lg:hidden">
              <RouteSwitcher routes={plan.routes} recommendedId={plan.recommended_route_id}
                selectedId={selectedId} onSelect={select} />
            </div>
          )}
          {plan && (
            <button type="button" onClick={() => requestView({ kind: "fit-routes" })} aria-keyshortcuts="F"
              className="absolute right-3 top-[4.75rem] z-[1000] min-h-10 rounded-md bg-white/95 px-3 text-xs font-medium text-slate-800
                shadow-lg ring-1 ring-slate-900/10 hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 lg:top-3">
              Fit routes
            </button>
          )}
          {pending && (
            <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-[1000] -translate-x-1/2 -translate-y-1/2
              rounded-full bg-slate-900/85 px-4 py-2 text-sm text-white shadow-lg">
              Planning routes…
            </div>
          )}

          <div className="pointer-events-none absolute inset-x-2 bottom-2 z-[1000] sm:inset-x-4 sm:bottom-4">
            <div className="pointer-events-auto">
              <ForecastPanel ref={bottomOverlayRef} departureTime={plan?.departure_time ?? null} maxHour={maxHour}
                hour={forecastHour} onHourChange={changeHour} showHeatmap={showHeatmap}
                onShowHeatmapChange={changeHeatmap} playing={playing} onPlayingChange={setPlaying} />
            </div>
          </div>
        </section>
      </main>

      <p role="status" className="sr-only">{status}</p>
      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)}
        enabled={shortcutsEnabled} onEnabledChange={setShortcutsEnabled} />
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div className="space-y-2" aria-hidden>
      <div className="h-4 w-32 rounded bg-slate-200 motion-safe:animate-pulse" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-28 rounded-lg bg-slate-200/70 motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

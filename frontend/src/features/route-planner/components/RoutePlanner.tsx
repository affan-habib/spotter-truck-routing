"use client";

import dynamic from "next/dynamic";
import { Suspense, useCallback, useState } from "react";
import { isDemoMode } from "../api/client";
import type { PlanRequest } from "../api/types";
import { usePlanRoutes } from "../hooks/usePlanRoutes";
import { ForecastSlider } from "./ForecastSlider";
import { PlannerForm, PlannerFormSkeleton } from "./PlannerForm";
import { RiskLegend } from "./RiskLegend";
import { RouteList } from "./RouteList";

const RouteMap = dynamic(() => import("./RouteMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-slate-200" aria-label="Loading map" />,
});

export function RoutePlanner() {
  const { result, pending, error, submit } = usePlanRoutes();
  const plan = result?.plan ?? null;
  const [selection, setSelection] = useState<{ planRef: unknown; id: string } | null>(null);
  const [forecastHour, setForecastHour] = useState(0);
  const [showHeatmap, setShowHeatmap] = useState(true);

  // A new plan resets selection to its recommendation without an extra effect pass.
  const selectedId =
    plan && selection?.planRef === plan ? selection.id : plan?.recommended_route_id ?? null;
  const onSelect = useCallback((id: string) => setSelection({ planRef: plan, id }), [plan]);

  const handleSubmit = useCallback(
    (req: PlanRequest) => {
      setForecastHour(0);
      void submit(req);
    },
    [submit],
  );

  return (
    <div className="flex h-dvh flex-col lg:flex-row">
      <aside className="flex max-h-[55dvh] w-full shrink-0 flex-col border-b border-slate-200 bg-slate-50 lg:max-h-none lg:w-[400px] lg:border-b-0 lg:border-r">
        <header className="border-b border-slate-200 px-5 py-4">
          <h1 className="text-lg font-semibold text-slate-900">Weather-Aware Truck Routing</h1>
          <p className="text-xs text-slate-600">Compare three routes by weather risk at your ETA, load and drive time.</p>
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {isDemoMode && (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Demo data: the backend is not connected, so routes and weather are simulated.
            </p>
          )}
          <Suspense fallback={<PlannerFormSkeleton />}>
            <PlannerForm pending={pending} onSubmit={handleSubmit} />
          </Suspense>
          {error && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          )}
          <div aria-live="polite" aria-busy={pending}>
            {plan && selectedId ? (
              <div className={pending ? "opacity-60 transition-opacity" : undefined}>
                <RouteList routes={plan.routes} recommendedId={plan.recommended_route_id}
                  recommendationReason={plan.recommendation_reason} selectedId={selectedId} onSelect={onSelect} />
              </div>
            ) : (
              !pending && (
                <p className="text-sm text-slate-500">
                  Enter a trip and choose <span className="font-medium">Plan routes</span> to compare options.
                </p>
              )
            )}
          </div>
        </div>
      </aside>

      <main className="relative min-h-0 flex-1">
        <RouteMap plan={plan} selectedId={selectedId} onSelect={onSelect}
          forecastHour={forecastHour} showHeatmap={showHeatmap} />
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[1000] flex flex-col items-start gap-2 sm:inset-x-6 sm:bottom-6">
          <div className="pointer-events-auto"><RiskLegend /></div>
          {plan && (
            <div className="pointer-events-auto w-full">
              <ForecastSlider departureTime={plan.departure_time} maxHour={plan.heatmap.hours - 1}
                hour={forecastHour} onHourChange={setForecastHour}
                showHeatmap={showHeatmap} onShowHeatmapChange={setShowHeatmap} />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

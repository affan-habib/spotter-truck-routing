"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Checkpoint, LatLng, PlanResponse } from "../api/types";
import type { MapViewRequest } from "../components/RouteMap";
import { scrollToMap } from "../lib/mapPanel";
import { buildTrack, HOUR_MS, truckAt } from "../lib/playback";
import { tripZone } from "../lib/tripTime";
import { useTripPlayback } from "./useTripPlayback";

type ViewRequestInput = { kind: "fit-routes" } | { kind: "show-point"; point: LatLng };

/** Everything the page shows about a plan: its routes, the selected one, and the truck on it. */
export function useTrip(plan: PlanResponse | null) {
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
  const showAllRoutes = useCallback(() => requestView({ kind: "fit-routes" }), [requestView]);

  const zone = useMemo(() => (plan ? tripZone(plan.time_zone) : null), [plan]);
  /** Every route prepared for playback, best first. */
  const tracks = useMemo(
    () => (plan ? [...plan.routes].sort((a, b) => a.rank - b.rank).map((r) => buildTrack(r, plan.departure_time)) : []),
    [plan],
  );
  const track = tracks.find((t) => t.route.id === selectedId) ?? null;

  const maxHour = plan ? plan.heatmap.hours - 1 : 0;
  const playback = useTripPlayback(track ? Math.min(track.arrivalHour, maxHour) : 0, maxHour);
  const { hour, seek } = playback;
  // A new plan starts at its departure, even when the truck was moved while the plan was loading.
  useLayoutEffect(() => seek(0), [plan, seek]);
  const truck = track ? truckAt(track, hour) : null;

  /** Moves the truck, and with it everything on screen, to a checkpoint. */
  const goToCheckpoint = useCallback((cp: Checkpoint) => {
    if (!plan) return;
    seek((Date.parse(cp.eta) - Date.parse(plan.departure_time)) / HOUR_MS);
    requestView({ kind: "show-point", point: [cp.lat, cp.lng] });
    scrollToMap();
  }, [plan, seek, requestView]);

  return { selectedId, select, viewRequest, showAllRoutes, zone, tracks, track, truck, maxHour, playback, goToCheckpoint };
}

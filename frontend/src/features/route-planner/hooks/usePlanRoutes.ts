"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { reportToSentry } from "@/lib/errorReporting";
import { planRoutes } from "../api/client";
import { PlanError } from "../api/errors";
import type { PlanRequest, PlanResponse } from "../api/types";

/** A failed plan: the message to show, and whether sending the same trip again can help. */
export interface PlanFailure {
  message: string;
  retryable: boolean;
}

/** A plan usually takes a few seconds. After this long, the page explains the wait. */
const SLOW_AFTER_MS = 8_000;

/**
 * Owns the in-flight planning request. A new submission aborts the previous one, a late
 * response from an aborted request is ignored, and the last good plan stays visible
 * while a new plan loads. A failure clears it, so old routes are never read as the answer to
 * the trip that failed.
 */
export function usePlanRoutes() {
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [pending, setPending] = useState(false);
  /** True once the plan being waited for has taken unusually long. */
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<PlanFailure | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const lastRequestRef = useRef<PlanRequest | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const submit = useCallback(async (req: PlanRequest) => {
    lastRequestRef.current = req;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setPending(true);
    setSlow(false);
    setError(null);
    const startedAt = performance.now();
    const seconds = () => Math.round((performance.now() - startedAt) / 1000);
    const slowTimer = window.setTimeout(() => {
      if (!controller.signal.aborted) setSlow(true);
    }, SLOW_AFTER_MS);
    try {
      const next = await planRoutes(req, controller.signal);
      if (controller.signal.aborted) return;
      setPlan(next);
      const best = next.routes.find((r) => r.id === next.recommended_route_id);
      track("trip_planned", {
        routes: next.routes.length,
        distance_miles: Math.round((best?.distance_miles ?? 0) / 50) * 50,
        worst_level: best?.summary.worst_level ?? "unknown",
        load_weight_lb: next.load_weight_lb,
        seconds: seconds(),
      });
    } catch (e) {
      if (controller.signal.aborted) return;
      setPlan(null);
      track("trip_plan_failed", { status: e instanceof PlanError ? e.status : null, seconds: seconds() });
      if (!(e instanceof PlanError)) reportToSentry(e);
      setError(
        e instanceof PlanError
          ? { message: e.message, retryable: e.retryable }
          : { message: "Something went wrong while planning routes.", retryable: true },
      );
    } finally {
      window.clearTimeout(slowTimer);
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setPending(false);
        setSlow(false);
      }
    }
  }, []);

  /** Re-sends the last request, e.g. after a network error. */
  const retry = useCallback(() => {
    if (lastRequestRef.current) void submit(lastRequestRef.current);
  }, [submit]);

  return { plan, pending, slow, error, submit, retry };
}

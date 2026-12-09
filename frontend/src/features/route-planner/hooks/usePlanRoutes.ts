"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { planRoutes } from "../api/client";
import { PlanError } from "../api/errors";
import type { PlanRequest, PlanResult } from "../api/types";

/**
 * Owns the in-flight planning request. A new submission aborts the previous one, a late
 * response from an aborted request is ignored, and the last good result stays visible
 * while a new plan loads or if it fails.
 */
export function usePlanRoutes() {
  const [result, setResult] = useState<PlanResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const lastRequestRef = useRef<PlanRequest | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const submit = useCallback(async (req: PlanRequest) => {
    lastRequestRef.current = req;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setPending(true);
    setError(null);
    try {
      const next = await planRoutes(req, controller.signal);
      if (controller.signal.aborted) return;
      setResult(next);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof PlanError ? e.message : "Something went wrong while planning routes.");
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setPending(false);
      }
    }
  }, []);

  /** Re-sends the last request, e.g. after a network error. */
  const retry = useCallback(() => {
    if (lastRequestRef.current) void submit(lastRequestRef.current);
  }, [submit]);

  return { result, pending, error, submit, retry };
}

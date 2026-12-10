"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { planRoutes } from "../api/client";
import { PlanError } from "../api/errors";
import type { PlanRequest, PlanResponse } from "../api/types";

/** A failed plan: the message to show, and whether sending the same trip again can help. */
export interface PlanFailure {
  message: string;
  retryable: boolean;
}

/**
 * Owns the in-flight planning request. A new submission aborts the previous one, a late
 * response from an aborted request is ignored, and the last good plan stays visible
 * while a new plan loads. A failure clears it, so old routes are never read as the answer to
 * the trip that failed.
 */
export function usePlanRoutes() {
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [pending, setPending] = useState(false);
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
    setError(null);
    try {
      const next = await planRoutes(req, controller.signal);
      if (controller.signal.aborted) return;
      setPlan(next);
    } catch (e) {
      if (controller.signal.aborted) return;
      setPlan(null);
      setError(
        e instanceof PlanError
          ? { message: e.message, retryable: e.retryable }
          : { message: "Something went wrong while planning routes.", retryable: true },
      );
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

  return { plan, pending, error, submit, retry };
}

"use client";

import { useEffect, useRef } from "react";
import type { PlanFailure } from "../hooks/usePlanRoutes";
import { scrollBehavior } from "../lib/motion";

/** Scrolls itself into view: on a phone it appears below the button that was just pressed. */
export function PlanAlert({ error, onRetry }: { error: PlanFailure; onRetry: () => void }) {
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

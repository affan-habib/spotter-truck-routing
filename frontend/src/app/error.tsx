"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";

/** Fallback for unexpected rendering errors; planning errors are handled inside the planner. */
export default function PlannerError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-bold tracking-tight">Something went wrong</h1>
      <p className="max-w-md text-sm text-neutral-600">
        The route planner hit an unexpected error. Your trip details were not sent anywhere.
      </p>
      <button type="button" onClick={() => retry()}
        className="min-h-12 rounded-lg bg-ink px-5 text-base font-medium text-white hover:bg-neutral-700 focus-ring">
        Try again
      </button>
    </main>
  );
}

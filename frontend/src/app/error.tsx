"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";

/** Fallback for unexpected rendering errors; planning errors are handled inside the planner. */
export default function PlannerError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-lg font-semibold text-slate-900">Something went wrong</h1>
      <p className="max-w-md text-sm text-slate-600">
        The route planner hit an unexpected error. Your trip details were not sent anywhere.
      </p>
      <button type="button" onClick={() => retry()}
        className="min-h-11 rounded-md bg-sky-700 px-4 text-sm font-semibold text-white hover:bg-sky-800
          focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2">
        Try again
      </button>
    </main>
  );
}

"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { reportToSentry } from "@/lib/errorReporting";

/** Fallback for unexpected rendering errors; planning errors are handled inside the planner. */
export default function PlannerError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
    reportToSentry(error);
  }, [error]);

  return (
    <main className="flex h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-bold tracking-tight">Something went wrong</h1>
      <p className="max-w-md text-sm text-neutral-600">
        The route planner hit an unexpected error. You may need to enter your trip again.
      </p>
      <button type="button" onClick={() => retry()}
        className="min-h-12 rounded-lg bg-accent px-5 text-base font-medium text-white hover:bg-accent-dark focus-ring">
        Try again
      </button>
    </main>
  );
}

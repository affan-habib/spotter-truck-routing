import { PlanError } from "./errors";
import type { PlanRequest, PlanResponse } from "./types";

/**
 * Base URL of the planning API, such as https://api.example.com/api. Development falls back to
 * the local Django server, so the app works without any configuration.
 */
export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "development" ? "http://localhost:8000/api" : "")
).replace(/\/$/, "");

/** A sleeping server can need a minute to start, and the plan itself takes some seconds more. */
export const PLAN_TIMEOUT_MS = 90_000;

/** Plans up to three routes, rated for weather risk, through the Django API. */
export async function planRoutes(req: PlanRequest, signal?: AbortSignal): Promise<PlanResponse> {
  if (!API_URL) {
    throw new PlanError("This site is not connected to the planning service (NEXT_PUBLIC_API_URL is not set).", {
      retryable: false,
    });
  }

  const timeout = AbortSignal.timeout(PLAN_TIMEOUT_MS);
  const failure = (e: unknown, otherwise: string) => {
    if (signal?.aborted) return e; // the caller cancelled: not an error to show
    if (timeout.aborted) return new PlanError("Planning took too long. Try again in a moment.");
    return new PlanError(otherwise);
  };

  let res: Response;
  try {
    res = await fetch(`${API_URL}/routes/plan/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(req),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (e) {
    throw failure(e, "Could not reach the planning service. Check your connection and try again.");
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch (e) {
    if (res.ok || signal?.aborted || timeout.aborted) {
      throw failure(e, "The planning service sent an unreadable answer. Try again.");
    }
    body = null; // an error page that is not JSON; the status still explains it below
  }

  if (!res.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    // A busy or failing service may answer next time; a rejected trip must be changed first.
    throw new PlanError(
      typeof detail === "string" ? detail : `The planning service returned an error (${res.status}). Try again.`,
      { retryable: res.status === 429 || res.status >= 500, status: res.status },
    );
  }
  return body as PlanResponse;
}

import { PlanError } from "./errors";
import type { PlanRequest, PlanResponse, PlanResult } from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");

export const isDemoMode = !API_URL;

/**
 * Plans three route options. Without NEXT_PUBLIC_API_URL it uses the in-browser demo
 * generator (loaded on demand so it never ships in API-backed builds' first load).
 */
export async function planRoutes(req: PlanRequest, signal?: AbortSignal): Promise<PlanResult> {
  if (!API_URL) {
    const { demoPlan } = await import("./demo");
    return { plan: await demoPlan(req, signal), source: "demo" };
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}/routes/plan/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(req),
      signal,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new PlanError("Could not reach the routing service. Check your connection and try again.");
  }

  if (!res.ok) {
    let detail: string | undefined;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // non-JSON error body; fall through to the generic message
    }
    throw new PlanError(detail ?? `The routing service returned an error (${res.status}).`);
  }

  return { plan: (await res.json()) as PlanResponse, source: "api" };
}

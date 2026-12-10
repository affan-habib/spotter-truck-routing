import type { PostHog } from "posthog-js/dist/module.slim.no-external";
import { afterLoad } from "./afterLoad";

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";

/**
 * The events sent besides page views. None carries a place: where a driver is going stays between
 * the driver and the planning service (ADR-0014).
 */
interface Events {
  /** `distance_miles` is rounded to 50, so that it does not point at a destination. */
  trip_planned: { routes: number; distance_miles: number; worst_level: string; load_weight_lb: number; seconds: number };
  /** `status` is the HTTP status, or null when the service did not answer. */
  trip_plan_failed: { status: number | null; seconds: number };
}

let client: Promise<PostHog | null> | null = null;

/** Starts counting visits. Without a key it does nothing, and PostHog is not even downloaded. */
export function startAnalytics() {
  if (!KEY || client) return;
  client = afterLoad()
    .then(() => import("posthog-js/dist/module.slim.no-external"))
    .then(({ default: posthog }) => {
      posthog.init(KEY, {
        api_host: HOST,
        defaults: "2026-08-30",
        persistence: "localStorage", // recognises a returning browser without a cookie
        // Both would read the page, which shows the places of the trip. This build of PostHog does
        // not contain them, and cannot load them; these lines keep it so if the import changes.
        autocapture: false,
        disable_session_recording: true,
        // No settings are fetched, so nothing can be switched on from PostHog's side either.
        advanced_disable_flags: true,
      });
      return posthog;
    })
    .catch(() => null); // blocked or offline: the planner works without it
}

export function track<Name extends keyof Events>(name: Name, properties: Events[Name]) {
  void client?.then((posthog) => posthog?.capture(name, properties));
}

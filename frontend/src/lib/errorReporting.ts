import { afterLoad } from "./afterLoad";

const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;

let sentry: Promise<typeof import("./sentryClient") | null> | null = null;

/**
 * Starts reporting errors to Sentry. Without a DSN it does nothing. Sentry loads after the page,
 * because it would add a seventh to the page's JavaScript; until then, errors wait in line.
 */
export function startErrorReporting() {
  if (!DSN || sentry) return;
  const onError = (event: ErrorEvent) => reportToSentry(event.error ?? event.message);
  const onRejection = (event: PromiseRejectionEvent) => reportToSentry(event.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  sentry = afterLoad()
    .then(() => import("./sentryClient"))
    .then((client) => {
      client.start(DSN); // from here on Sentry listens for both itself
      return client;
    })
    .catch(() => null) // blocked or offline: the planner works without it
    .finally(() => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    });
}

/** Reports an error nobody expected that the app caught. Uncaught ones are reported by themselves. */
export function reportToSentry(error: unknown) {
  void sentry?.then((client) => client?.captureException(error, { mechanism: { handled: false } }));
}

import { breadcrumbsIntegration, captureException, init } from "@sentry/browser";

/** Sentry itself, in a module of its own so that errorReporting.ts can load it after the page. */
export function start(dsn: string) {
  init({
    dsn,
    environment: process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NODE_ENV,
    release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
    // Reports say what failed and where in the code, not who was travelling or to where (ADR-0014).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
    integrations: (defaults) => [
      // PostHog counts visits; this would send Sentry a session for each one.
      ...defaults.filter(({ name }) => name !== "BrowserSession"),
      // The trail of clicks before an error would name buttons after the places of the trip.
      breadcrumbsIntegration({ dom: false }),
    ],
  });
}

export { captureException };

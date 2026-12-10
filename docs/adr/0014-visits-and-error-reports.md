# ADR-0014: PostHog for visits and Sentry for errors, without trip details

- Status: Proposed
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

The app is public, and nothing shows whether anyone uses it or what fails for them. Affan Habib
asked to see who is visiting and which errors happen. Which services should collect that, and
what may they be told about a driver?

## Decision drivers

- Visits, countries, devices and planned trips at a glance, and errors with their stack trace.
- Free at this size.
- Origins, destinations and positions are private. They already stay out of URLs and logs
  ([ADR-0012](0012-place-suggestions.md)).
- The page must stay fast, and work when either service is blocked or down.

## Considered options

1. PostHog for visits, Sentry for errors
2. PostHog for both
3. Sentry for both

## Decision outcome

Chosen option: "option 1", because each is built for its half, and both are free at this size.

- **Off by default.** Each needs a key from the environment. Development, tests and forks send
  nothing.
- **PostHog, in the browser:** page views, time on the page, and two events. `trip_planned` has the
  number of routes, the distance to the nearest 50 miles, the worst risk level, the load and the wait; `trip_plan_failed`
  has the HTTP status and the wait. Automatic click capture and session recording are off, because
  both would read places from the page.
- **Visitors are anonymous.** A random id in the browser's local storage recognises a returning
  browser. There is no cookie, and no name or account to show. PostHog derives the country and city
  from the IP address.
- **Sentry, in the browser:** uncaught errors and rendering errors. Expected planning failures are
  PostHog events instead. The trail of clicks is off, because buttons are named after places.
- **Sentry, in the API:** unexpected errors, and plans that fail because a provider failed or is over
  its quota, at most once every ten minutes for each provider. Request bodies, headers, client addresses and the values of variables are not sent.
  Sentry does not record calls to the providers, whose URLs contain places and the TomTom key.
- **Both load once the page has loaded,** in files of their own, so the first load grows by less than 1 kB.
  Errors thrown before Sentry is ready are kept and sent.
- **Source maps** are uploaded to Sentry and then deleted when the build has `SENTRY_AUTH_TOKEN`,
  `SENTRY_ORG` and `SENTRY_PROJECT`. Without them, browser stack traces show minified code.

### Consequences

- Good, because problems are visible without a driver reporting them.
- Good, because a leak of either account reveals no trips.
- Bad, because some browsers and extensions block both, so visits are undercounted.
- Bad, because an error report does not say which trip caused it.
- Bad, because the city PostHog derives can be near where a driver starts.
- Bad, because local storage is still storage on the visitor's device. A public launch in the EU
  needs a legal check on consent first.

### Confirmation

`e2e/telemetry.spec.ts` reads everything the browser sends to both services while trips are
planned, when one fails and when an error is thrown, and checks that no place is in it.
`test_error_reports.py` does the same for the API, through its real WSGI entry point.

## Pros and cons of the options

### PostHog for both

- Good, because there is one account and one script.
- Bad, because its error tracking is younger than Sentry's, and the API would need a second SDK anyway.

### Sentry for both

- Good, because there is one account.
- Bad, because it does not count visitors.

## More information

- [PostHog for Next.js](https://posthog.com/docs/libraries/next-js)
- [Sentry's `dataCollection` option](https://docs.sentry.io/platforms/javascript/configuration/options/#dataCollection)
- [Sentry for Django](https://docs.sentry.io/platforms/python/integrations/django/)

Revisit when the app has accounts, because visitors would then have names.

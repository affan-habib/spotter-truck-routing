/** Addresses of the servers the end-to-end tests start; they avoid the development ports. */
export const STUB_URL = "http://127.0.0.1:8190";
export const API_URL = "http://127.0.0.1:8110";
export const WEB_URL = "http://127.0.0.1:3310";

/** The TomTom key the API sends to the stub, which rejects any other. */
export const STUB_TOMTOM_KEY = "e2e-stub-key";

/** Sentry's browser client sends its reports to `/api/1/envelope/` on the stub. */
export const STUB_SENTRY_DSN = `${STUB_URL.replace("//", "//e2e@")}/1`;

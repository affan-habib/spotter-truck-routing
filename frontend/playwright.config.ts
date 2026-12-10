import { defineConfig, devices } from "@playwright/test";
import { API_URL, STUB_SENTRY_DSN, STUB_TOMTOM_KEY, STUB_URL, WEB_URL } from "./e2e/support/servers";

/**
 * End-to-end tests drive the built frontend in Chromium against the real Django API. By
 * default the API's providers are a local stub (e2e/support/provider-stub.mjs), so the tests
 * are deterministic and make no external calls. E2E_LIVE=1 runs only the tests tagged @live,
 * with the API calling the real providers.
 */
const live = process.env.E2E_LIVE === "1";
const port = (url: string) => new URL(url).port;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  grep: live ? /@live/ : undefined,
  grepInvert: live ? undefined : /@live/,
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node e2e/support/provider-stub.mjs",
      url: `${STUB_URL}/__stub/health`,
      env: { STUB_PORT: port(STUB_URL), STUB_TOMTOM_KEY },
    },
    {
      command: `uv run python manage.py runserver 127.0.0.1:${port(API_URL)} --noreload`,
      cwd: "../backend",
      url: `${API_URL}/api/health/`,
      timeout: 120_000,
      env: {
        DJANGO_DEBUG: "false",
        DJANGO_SECRET_KEY: "end-to-end-tests-only",
        DJANGO_ALLOWED_HOSTS: "127.0.0.1",
        CORS_ALLOWED_ORIGINS: WEB_URL,
        PLAN_THROTTLE_RATE: "1000/min",
        SUGGEST_THROTTLE_RATE: "1000/min",
        REDIS_URL: "",
        SENTRY_DSN: "",
        // Live runs use TOMTOM_API_KEY from the environment, or the keyless fallback without it.
        TOMTOM_API_KEY: live ? (process.env.TOMTOM_API_KEY ?? "") : STUB_TOMTOM_KEY,
        TOMTOM_BASE_URL: live ? "" : STUB_URL,
        OSRM_BASE_URL: live ? "" : STUB_URL,
        NOMINATIM_BASE_URL: live ? "" : STUB_URL,
        OPEN_METEO_BASE_URL: live ? "" : STUB_URL,
        OPEN_METEO_GEOCODING_BASE_URL: live ? "" : STUB_URL,
      },
    },
    {
      // A production build in its own folder, so it never replaces a normal build in .next.
      command: `npm run build && npm run start -- --hostname 127.0.0.1 --port ${port(WEB_URL)}`,
      url: WEB_URL,
      timeout: 300_000,
      env: {
        NEXT_DIST_DIR: ".next-e2e",
        NEXT_PUBLIC_API_URL: `${API_URL}/api`,
        NEXT_PUBLIC_MAP_TILE_URL: `${STUB_URL}/tiles/{z}/{x}/{y}.png`,
        // Visits and errors go to the stub, so that tests can read what leaves the browser.
        NEXT_PUBLIC_POSTHOG_KEY: "phc_e2e",
        NEXT_PUBLIC_POSTHOG_HOST: `${STUB_URL}/posthog`,
        NEXT_PUBLIC_SENTRY_DSN: STUB_SENTRY_DSN,
        SENTRY_AUTH_TOKEN: "",
      },
    },
  ],
});

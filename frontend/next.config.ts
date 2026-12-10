import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The end-to-end tests build into their own folder (see playwright.config.ts).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// With SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT set, the build uploads source maps, so that
// Sentry shows the original code, and then deletes them: the site never serves them.
export default process.env.SENTRY_AUTH_TOKEN ? withSentryConfig(nextConfig, { silent: true, telemetry: false }) : nextConfig;

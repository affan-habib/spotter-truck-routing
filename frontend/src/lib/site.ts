export const SITE_NAME = "Weather-Aware Truck Routing";
export const SITE_DESCRIPTION = "Choose the safest truck route by weather risk, load weight and travel time.";

/** The public address, for links that must be absolute. Vercel sets its variable on every build. */
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

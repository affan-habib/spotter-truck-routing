export const SITE_NAME = "Drive ahead of the weather";
/** For the browser tab, search results and shared links, where the name alone does not say what this is. */
export const SITE_TITLE = `${SITE_NAME} · Truck route planner`;
export const SITE_DESCRIPTION = "Choose the safest truck route by weather risk, load weight and travel time.";

/** The public address, for links that must be absolute. Vercel sets its variable on every build. */
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

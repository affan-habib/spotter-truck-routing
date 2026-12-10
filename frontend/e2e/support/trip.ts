import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { STUB_URL } from "./servers";

/** Fills in the trip (Denver to Chicago unless given) and submits it. */
export async function planTrip(page: Page, trip: { origin?: string; destination?: string } = {}) {
  // Once there is a plan, the form is folded into the trip summary.
  const edit = page.getByRole("button", { name: "Edit trip" });
  if (await edit.isVisible()) await edit.click();
  await page.getByLabel("Origin").fill(trip.origin ?? "Denver, CO");
  await page.getByLabel("Destination").fill(trip.destination ?? "Chicago, IL");
  await page.getByRole("button", { name: "Find the safest route" }).click();
}

/** Plans the default trip and waits for its results. */
export async function planDefaultTrip(page: Page) {
  await planTrip(page);
  await expect(page.getByRole("status")).toHaveText("3 routes found. Route B is recommended.");
}

/**
 * Makes the stub fail the next `times` provider requests whose URL contains `match`. The API
 * retries a failed request once, so two failures make one plan fail.
 */
export async function failProviderRequests(request: APIRequestContext, match: string, times = 2) {
  const response = await request.post(`${STUB_URL}/__stub/fail`, { data: { match, times, status: 500 } });
  expect(response.ok()).toBe(true);
}

/**
 * A random ZIP code, which the stub ignores when geocoding. A query that includes it is new to
 * the API's geocoding cache, and its armed failures belong to one test, even in parallel runs.
 */
export function freshZip() {
  return String(Math.floor(Math.random() * 100_000)).padStart(5, "0");
}

/** The ranked route cards in the trip panel. */
export function routeCards(page: Page) {
  return page.getByRole("radiogroup", { name: "Choose a route" }).getByRole("radio");
}

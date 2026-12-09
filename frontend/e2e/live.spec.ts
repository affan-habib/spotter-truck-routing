import { expect, test } from "@playwright/test";
import { planTrip } from "./support/trip";

// Runs only with E2E_LIVE=1, against the real providers. Without TOMTOM_API_KEY that means the
// OSRM demo server and Nominatim, whose usage policies allow light use only: keep this to one plan.
test("plans a trip with the real providers", { tag: "@live" }, async ({ page }) => {
  test.skip(process.env.E2E_LIVE !== "1", "Set E2E_LIVE=1 to call the real providers.");
  test.setTimeout(120_000);

  await page.goto("/");
  await planTrip(page);

  await expect(page.getByRole("status")).toHaveText(/^\d routes? found\./, { timeout: 90_000 });
  await expect(page.getByRole("link", { name: "Open-Meteo (CC BY 4.0)" })).toBeVisible();
});

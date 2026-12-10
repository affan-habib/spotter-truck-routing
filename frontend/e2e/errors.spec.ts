import { expect, test } from "@playwright/test";
import { failProviderRequests, freshZip, planDefaultTrip, planTrip, routeCards } from "./support/trip";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("checks the form and focuses the first problem", async ({ page }) => {
  await page.clock.install({ time: new Date().setHours(12, 0, 0, 0) });
  await page.reload();
  const origin = page.getByLabel("Origin");
  const load = page.getByLabel("Load weight (lb)");
  const departure = page.getByRole("button", { name: /^Departure/ });

  await origin.fill("");
  await load.fill("90000");
  await page.getByRole("button", { name: "Find the safest route" }).click();
  await expect(origin).toBeFocused();
  await expect(origin).toHaveAccessibleDescription("Enter where the trip starts.");
  await expect(load).toHaveAccessibleDescription("Enter a load between 1 and 80,000 lb.");

  // A departure that has passed, as in a tab left open for hours.
  await origin.fill("Denver, CO");
  await page.getByLabel("Destination").fill("Chicago, IL");
  await load.fill("36000");
  await departure.click();
  await page.getByRole("button", { name: "Set time" }).click();
  await page.clock.fastForward("04:00:00");
  await page.getByRole("button", { name: "Find the safest route" }).click();
  await expect(departure).toBeFocused();
  await expect(departure).toHaveAccessibleDescription("Choose a departure time no more than an hour in the past.");
  await expect(departure).toHaveCSS("border-color", await load.evaluate((el) => {
    // The same red as any other field with an error.
    el.setAttribute("aria-invalid", "true");
    const color = getComputedStyle(el).borderColor;
    el.removeAttribute("aria-invalid");
    return color;
  }));
  await expect(page.getByRole("status")).toHaveText("");
});

test("recovers from a provider failure with Try again", async ({ page, request }) => {
  const origin = `Omaha, NE ${freshZip()}`;
  await failProviderRequests(request, `/geocode/${origin}`);

  await planTrip(page, { origin, destination: "Kansas City, MO" });
  const alert = page.getByRole("alert").filter({ hasText: "We couldn't get an answer from TomTom." });
  await expect(alert).toBeVisible();

  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("status")).toHaveText(/^3 routes found\./);
  await expect(alert).toBeHidden();
});

test("explains an unknown place, offers no retry and clears the last plan", async ({ page }) => {
  await planDefaultTrip(page);

  await planTrip(page, { origin: "Atlantis, ZZ" });
  const alert = page.getByRole("alert").filter({ hasText: "We couldn't find “Atlantis, ZZ”." });
  await expect(alert).toBeVisible();
  await expect(alert.getByRole("button", { name: "Try again" })).toHaveCount(0);

  // Old routes must not look like the answer to the trip that failed.
  await expect(routeCards(page)).toHaveCount(0);
  await expect(page.locator(".truck-marker")).toHaveCount(0);
  await expect(page.getByLabel("Origin")).toHaveValue("Atlantis, ZZ");
});

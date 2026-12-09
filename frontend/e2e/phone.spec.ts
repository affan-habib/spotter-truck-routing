import { expect, test } from "@playwright/test";
import { planDefaultTrip, routeCards } from "./support/trip";

test.use({ viewport: { width: 390, height: 844 } });

test("switches between the trip and the map on a phone", async ({ page }) => {
  await page.goto("/");
  const view = page.getByRole("group", { name: "View" });
  const tripButton = view.getByRole("button", { name: "Trip and routes", exact: true });
  const mapButton = view.getByRole("button", { name: "Map", exact: true });
  const planButton = page.getByRole("button", { name: "Plan routes" });
  await expect(tripButton).toHaveAttribute("aria-pressed", "true");

  await planDefaultTrip(page);
  await page.getByRole("button", { name: "View map" }).click();
  await expect(mapButton).toHaveAttribute("aria-pressed", "true");
  await expect(planButton).toBeHidden();

  // The compact route picker over the map changes the selection for both views.
  const picker = page.getByRole("radiogroup", { name: "Route", exact: true });
  await expect(picker.getByRole("radio")).toHaveCount(3);
  await picker.getByRole("radio", { name: /^Route C/ }).click();
  await expect(picker.getByRole("radio", { name: /^Route C/ })).toHaveAttribute("aria-checked", "true");

  await tripButton.click();
  await expect(planButton).toBeVisible();
  await expect(routeCards(page).filter({ hasText: "Route C" })).toHaveAttribute("aria-checked", "true");
});

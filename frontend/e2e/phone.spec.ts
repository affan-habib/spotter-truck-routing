import { expect, test } from "@playwright/test";
import { planDefaultTrip, planTrip, routeCards } from "./support/trip";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("brings the results into view after planning on a phone", async ({ page }) => {
  await planDefaultTrip(page);

  // The form folds into the trip summary, and everything needed to choose and play is on screen.
  await expect(page.getByRole("button", { name: "Find the safest route" })).toBeHidden();
  const picker = page.getByRole("radiogroup", { name: "Route", exact: true });
  await expect(picker.getByRole("radio")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Edit trip" })).toBeInViewport({ ratio: 1 });
  await expect(picker).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".truck-badge")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Play trip" })).toBeInViewport({ ratio: 1 });

  // The page scrolls up and down only.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
});

test("keeps the route picker and the route cards in step without moving the page", async ({ page }) => {
  await planDefaultTrip(page);
  const picker = page.getByRole("radiogroup", { name: "Route", exact: true });
  await picker.getByRole("radio", { name: /^Route C/ }).click();

  await expect(picker.getByRole("radio", { name: /^Route C/ })).toHaveAttribute("aria-checked", "true");
  await expect(routeCards(page).filter({ hasText: "Route C" })).toHaveAttribute("aria-checked", "true");
  await expect(picker).toBeInViewport({ ratio: 1 });
});

test("shows a checkpoint from the list on the map", async ({ page }) => {
  await planDefaultTrip(page);
  await page.getByRole("button", { name: /^Show all \d+ checkpoints/ }).click();
  await page.getByRole("list", { name: "Checkpoints on Route B" }).getByRole("button", { name: /100 mi/ }).first().click();

  await expect(page.getByRole("region", { name: "Current checkpoint" })).toContainText("mile 100");
  await expect(page.locator(".truck-badge")).toBeInViewport();
});

test("loads without moving the page", async ({ page }) => {
  await page.addInitScript(() => {
    const shifts: number[] = [];
    Object.assign(window, { shifts });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) shifts.push((entry as PerformanceEntry & { value: number }).value);
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Find the safest route" })).toBeVisible();
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await page.waitForTimeout(300); // shifts are reported just after the frame that caused them

  const total = await page.evaluate(() => (window as unknown as { shifts: number[] }).shifts.reduce((a, b) => a + b, 0));
  expect(total).toBeLessThan(0.02);
});

test("shows an error next to the form", async ({ page }) => {
  await planDefaultTrip(page);
  await planTrip(page, { origin: "Atlantis, ZZ" });

  await expect(page.getByRole("alert").filter({ hasText: "We couldn't find" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Find the safest route" })).toBeVisible();
  await expect(routeCards(page)).toHaveCount(0);
});

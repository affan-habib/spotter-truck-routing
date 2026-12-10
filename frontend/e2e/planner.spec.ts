import { expect, test, type Page } from "@playwright/test";
import { planDefaultTrip, routeCards } from "./support/trip";

// The stub's storm sits on the direct Denver–Chicago route (Route A, the fastest). Routes B and C
// curve around it, and B is the shorter of the two.

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("recommends the route that avoids the storm and credits the data sources", async ({ page }) => {
  await planDefaultTrip(page);

  const cards = routeCards(page);
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toHaveAccessibleName(/^Route B, recommended\. .*Highest risk Low,/);
  await expect(cards.nth(2)).toHaveAccessibleName(/^Route A\. .* mi of High risk from mile \d+\. Highest risk High,/);
  await expect(page.getByText(/^Route B avoids \d+ mi of High risk on Route A\. It takes \d+ min longer\.$/).filter({ visible: true })).toBeVisible();

  await expect(page.locator("canvas.leaflet-image-layer")).toBeVisible();
  for (const source of ["TomTom Routing API (truck)", "TomTom Search API", "Open-Meteo (CC BY 4.0)"]) {
    await expect(page.getByRole("link", { name: source })).toBeVisible();
  }
  await expect(page.getByRole("list", { name: "Notes about these routes" })).toHaveCount(0);
});

test("selects routes with the mouse, the arrow keys and the number keys", async ({ page }) => {
  await planDefaultTrip(page);
  const cards = routeCards(page);
  await expect(cards.nth(0)).toHaveAttribute("aria-checked", "true");

  await cards.nth(2).click();
  await expect(cards.nth(2)).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText(/^Checkpoints on Route A \(\d+\)$/)).toBeVisible();

  await page.keyboard.press("ArrowUp");
  await expect(cards.nth(1)).toHaveAttribute("aria-checked", "true");
  await expect(cards.nth(1)).toBeFocused();

  await page.keyboard.press("1");
  await expect(cards.nth(0)).toHaveAttribute("aria-checked", "true");
});

test("names every route on the map, and a name selects its route", async ({ page }) => {
  await planDefaultTrip(page);
  const labels = page.locator(".route-label");
  await expect(labels).toHaveCount(3);
  await expect(page.locator(".route-label-selected")).toHaveText(/^B/);

  await labels.filter({ hasText: /^C/ }).click();
  await expect(page.locator(".route-label-selected")).toHaveText(/^C/);
  await expect(routeCards(page).filter({ hasText: "Route C" })).toHaveAttribute("aria-checked", "true");
});

test("drives the truck along the selected route into the storm", async ({ page }) => {
  await planDefaultTrip(page);
  const panel = page.getByRole("region", { name: "At the truck" });
  const slider = page.getByRole("slider", { name: "Forecast hour" });
  await expect(panel).toContainText("Mile 0 of");
  await expect(panel).toContainText("Low risk all the way to the destination.");

  // Route A, the fastest, runs through the storm.
  await page.keyboard.press("3");
  await expect(panel).toContainText(/High risk in \d+ mi, about .* from now \(Wind 28 mph, Snow 1\.2 in\/hr\)\./);
  const start = await page.locator(".truck-badge").boundingBox();
  await slider.fill("8");
  await expect(panel).toContainText("Snow 1.2 in/hr: High");
  await expect(panel).toContainText(/High risk for another \d+ mi/);
  await expect.poll(async () => (await page.locator(".truck-badge").boundingBox())!.x).toBeGreaterThan(start!.x + 50);

  await slider.fill("48");
  await expect(panel).toContainText("Arrived in Chicago, IL");
});

test("shows times in the origin's time zone", async ({ browser }) => {
  // The stub puts every origin in Mountain Time; this viewer is in Karachi.
  const context = await browser.newContext({ timezoneId: "Asia/Karachi", viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByLabel("Departure")).toHaveAccessibleDescription("Your local time (GMT+5)");
  const typed = await page.getByLabel("Departure").inputValue();
  await planDefaultTrip(page);

  const expected = new Date(`${typed}:00+05:00`).toLocaleString("en-US", {
    timeZone: "America/Denver", weekday: "short", hour: "numeric", minute: "2-digit",
  }).replace(/\s/g, " ");
  await expect(page.getByRole("list", { name: "Trip details" })).toContainText(`Leave ${expected}`);
  await expect(page.getByText("Times in Mountain Time (origin)").filter({ visible: true })).toBeVisible();
  await context.close();
});

test("plays with reduced motion in whole hours", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await planDefaultTrip(page);
  const slider = page.getByRole("slider", { name: "Forecast hour" });
  await page.getByRole("button", { name: "Play trip" }).click();
  await expect(slider).toHaveValue("1");
  await expect(slider).toHaveValue("2");
});

test("steps through and plays the forecast hours", async ({ page }) => {
  await planDefaultTrip(page);
  const slider = page.getByRole("slider", { name: "Forecast hour" });
  await expect(slider).toHaveValue("0");

  await page.keyboard.press("]");
  await expect(slider).toHaveValue("1");
  await page.keyboard.press("[");
  await expect(slider).toHaveValue("0");

  // The storm lasts 30 hours, so the heatmap looks different 40 hours after departure.
  const atDeparture = await heatmapSignature(page);
  await slider.fill("40");
  await expect(slider).toHaveAttribute("aria-valuetext", /^40 hours after departure, /);
  await expect.poll(() => heatmapSignature(page)).not.toBe(atDeparture);

  // The truck arrived long before hour 40, so Play starts the trip over, and stops on arrival.
  await page.getByRole("button", { name: "Play trip" }).click();
  await expect(page.getByRole("button", { name: "Pause trip" })).toBeVisible();
  await expect.poll(async () => Number(await slider.inputValue())).toBeLessThan(10);
  await page.keyboard.press("p");
  await expect(page.getByRole("button", { name: "Play trip" })).toBeVisible();
  await slider.fill("17");
  await page.getByRole("button", { name: "Play trip" }).click();
  await expect(page.getByRole("region", { name: "At the truck" })).toContainText("Arrived in Chicago, IL");
  await expect(page.getByRole("button", { name: "Play trip" })).toBeVisible();

  await page.keyboard.press("h");
  await expect(page.getByRole("checkbox", { name: "Weather heatmap" })).not.toBeChecked();
  await expect(page.locator("canvas.leaflet-image-layer")).toHaveCount(0);
  // The slider still moves the truck.
  await page.keyboard.press("[");
  await expect(page.getByRole("region", { name: "At the truck" })).not.toContainText("Arrived");
});

test("shows a checkpoint on the map", async ({ page }) => {
  await planDefaultTrip(page);

  await page.getByText(/^Checkpoints on Route B/).click();
  await page.getByRole("button", { name: "Show mile 100 on the map" }).click();

  const popup = page.locator(".leaflet-popup");
  await expect(popup).toBeVisible();
  await expect(popup).toContainText("Route B, mile 100");
});

test("lists the keyboard shortcuts and can turn them off", async ({ page }) => {
  await planDefaultTrip(page);
  const slider = page.getByRole("slider", { name: "Forecast hour" });
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });

  await page.keyboard.press("?");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Enable single-key shortcuts").uncheck();
  await dialog.getByRole("button", { name: "Close keyboard shortcuts" }).click();
  await expect(dialog).toBeHidden();
  await page.keyboard.press("]");
  await expect(slider).toHaveValue("0");

  await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
  await dialog.getByLabel("Enable single-key shortcuts").check();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.keyboard.press("]");
  await expect(slider).toHaveValue("1");
});

/** A checksum of the heatmap canvas's pixels. */
function heatmapSignature(page: Page) {
  return page.locator("canvas.leaflet-image-layer").evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum = (sum * 31 + data[i]) >>> 0;
    return sum;
  });
}

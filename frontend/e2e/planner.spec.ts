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
  await expect(cards.nth(0)).toHaveAccessibleName(/^Route B, recommended\. .*highest risk Low\./);
  await expect(cards.nth(2)).toHaveAccessibleName(/^Route A\. .*highest risk High\./);
  await expect(page.getByText("Route B is recommended: shortest travel time (compared with Route C).")).toBeVisible();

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

  await page.getByRole("button", { name: "Play forecast animation" }).click();
  await expect(page.getByRole("button", { name: "Pause forecast animation" })).toBeVisible();
  await expect.poll(() => slider.inputValue()).not.toBe("40");
  await page.keyboard.press("p");
  await expect(page.getByRole("button", { name: "Play forecast animation" })).toBeVisible();

  await page.keyboard.press("h");
  await expect(page.getByRole("checkbox", { name: "Weather heatmap" })).not.toBeChecked();
  await expect(page.locator("canvas.leaflet-image-layer")).toHaveCount(0);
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

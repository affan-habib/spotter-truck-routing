import { expect, test, type Page } from "@playwright/test";
import { planDefaultTrip, planTrip, routeCards } from "./support/trip";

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
  await expect(cards.nth(2)).toHaveAccessibleName(/^Route A, fastest\. .* mi of High risk from mile \d+\. Highest risk High,/);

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
  await expect(page.locator(".route-label-selected")).toHaveText("Route A");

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
  await expect(page.locator(".route-label-selected")).toHaveText("Route B");

  await labels.filter({ hasText: "Route C" }).click();
  await expect(page.locator(".route-label-selected")).toHaveText("Route C");
  await expect(routeCards(page).filter({ hasText: "Route C" })).toHaveAttribute("aria-checked", "true");
});

test("drives the truck along the selected route into the storm", async ({ page }) => {
  await planDefaultTrip(page);
  const panel = page.getByRole("region", { name: "Current checkpoint" });
  const slider = page.getByRole("slider", { name: "Forecast hour" });
  await expect(panel).toContainText("Checkpoint 1 of 40");
  await expect(panel).toContainText("Low risk all the way to the destination.");

  // Route A, the fastest, runs through the storm.
  await page.keyboard.press("3");
  await expect(panel).toContainText(/High risk in \d+ mi, about .* from now \(Wind 28 mph, Snow 1\.2 in\/hr\)\./);
  const start = await page.locator(".truck-badge").boundingBox();
  await slider.fill("8");
  await expect(panel).toContainText("Heavy snow, 28 mph wind, high risk");
  await expect(panel).toContainText("24°F, wind from the northwest");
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
  await page.getByRole("button", { name: /^Departure/ }).click();
  const picker = page.getByRole("dialog", { name: "Departure" });
  for (const choice of ["Tomorrow", "6", "15", "AM"]) await picker.getByRole("option", { name: choice, exact: true }).click();
  await picker.getByRole("button", { name: "Set time" }).click();
  const field = page.getByRole("button", { name: "Departure Tomorrow, 6:15 AM" });
  await expect(field).toBeFocused();
  const chosen = await page.evaluate(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.setHours(6, 15, 0, 0);
  });
  await planDefaultTrip(page);

  const expected = new Date(chosen).toLocaleString("en-US", {
    timeZone: "America/Denver", weekday: "short", hour: "numeric", minute: "2-digit",
  }).replace(/\s/g, " ");
  await expect(page.getByRole("list", { name: "Trip details" })).toContainText(`Leave ${expected}`);
  await expect(page.getByText(/^Times in/)).toHaveCount(0); // said only when they are not the origin's
  await context.close();
});

test("leaves now unless a time is scheduled", async ({ page }) => {
  const departureField = page.getByRole("button", { name: /^Departure/ });
  const picker = page.getByRole("dialog", { name: "Departure" });
  await expect(departureField).toHaveText(/^Today, /);

  // With the keyboard, and by scrolling a wheel.
  await departureField.press("Enter");
  const day = picker.getByRole("listbox", { name: "Day" });
  await day.press("End");
  await picker.getByRole("listbox", { name: "Hour" }).press("Home");
  await picker.getByRole("listbox", { name: "AM or PM" }).press("ArrowUp");
  await picker.getByRole("listbox", { name: "Minute" }).evaluate((wheel) => wheel.scrollTo(0, 80));
  await expect(picker.getByRole("option", { name: "30", exact: true })).toHaveAttribute("aria-selected", "true");
  await picker.getByRole("button", { name: "Set time" }).click();
  await expect(departureField).toContainText(", 12:30 AM");

  await departureField.press("Enter");
  await picker.getByRole("button", { name: "Leave now" }).click();
  await expect(departureField).toHaveText(/^Today, /);

  const sent = page.waitForRequest((request) => request.url().endsWith("/routes/plan/") && request.method() === "POST");
  await planDefaultTrip(page);
  const departure = Date.parse((await sent).postDataJSON().departure_time);
  expect(Math.abs(Date.now() - departure)).toBeLessThan(60_000);
});

test("reopens the departure picker at a time set within the current hour", async ({ page }) => {
  await page.clock.install({ time: new Date().setHours(12, 5, 0, 0) });
  await page.reload();
  const departureField = page.getByRole("button", { name: /^Departure/ });
  const picker = page.getByRole("dialog", { name: "Departure" });
  await departureField.click();
  await page.clock.runFor(1_000); // the wheels settle
  await picker.getByRole("option", { name: "12", exact: true }).click();
  await picker.getByRole("option", { name: "30", exact: true }).click();
  await picker.getByRole("button", { name: "Set time" }).click();
  await expect(departureField).toHaveText("Today, 12:30 PM");

  await departureField.click();
  await page.clock.runFor(1_000);
  await picker.getByRole("button", { name: "Set time" }).click();
  await expect(departureField).toHaveText("Today, 12:30 PM");
});

test("starts a new trip at its departure, even when the truck was moved while it loaded", async ({ page }) => {
  await planDefaultTrip(page);
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await page.route("**/api/routes/plan/", async (route) => {
    await held;
    await route.continue();
  });
  const slider = page.getByRole("slider", { name: "Forecast hour" });
  await planTrip(page, { destination: "Omaha, NE" });
  await slider.fill("5");
  await expect(slider).toHaveValue("5");
  answer();
  await expect(page.getByRole("heading", { name: "Denver, CO to Omaha, NE" })).toBeVisible();
  await expect(slider).toHaveValue("0");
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
  await expect(page.getByRole("region", { name: "Current checkpoint" })).toContainText("Arrived in Chicago, IL");
  await expect(page.getByRole("button", { name: "Play trip" })).toBeVisible();

  await page.keyboard.press("h");
  await expect(page.getByRole("checkbox", { name: "Weather heatmap" })).not.toBeChecked();
  await expect(page.locator("canvas.leaflet-image-layer")).toHaveCount(0);
  // The slider still moves the truck.
  await page.keyboard.press("[");
  await expect(page.getByRole("region", { name: "Current checkpoint" })).not.toContainText("Arrived");
});

test("keeps the checkpoint list and the truck in step", async ({ page }) => {
  await planDefaultTrip(page);
  const list = page.getByRole("list", { name: "Checkpoints on Route B" });
  await expect(list).toBeHidden();
  await page.getByRole("button", { name: "Show all 40 checkpoints" }).click();
  const panel = page.getByRole("region", { name: "Current checkpoint" });
  const current = list.locator("[aria-current=step]");
  await expect(current).toContainText("Start");

  // Choosing a checkpoint moves the truck there.
  await list.getByRole("button", { name: /100 mi/ }).first().click();
  await expect(panel).toContainText("mile 100");
  await expect(current).toContainText("100 mi");

  // Moving the truck moves the list, which scrolls to keep the checkpoint visible.
  await page.getByRole("slider").fill("48");
  await expect(list.getByRole("button").last()).toHaveAttribute("aria-current", "step");
  await expect(current).toBeInViewport({ ratio: 1 });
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

  const button = page.getByRole("button", { name: "Keyboard shortcuts" });
  const tooltip = button.getByText("Keyboard shortcuts");
  await expect(tooltip).toBeHidden();
  await button.hover();
  await expect(tooltip).toBeVisible();
  await button.click();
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

/** The pixels of the weather picture. */
const scenePixels = (page: Page) =>
  page.getByRole("region", { name: "Current checkpoint" }).locator("canvas").evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());

/** The weather picture once it has stopped changing. The last drawing can come a frame after the click that stops it. */
async function settledScene(page: Page) {
  let pixels = "";
  await expect(async () => {
    pixels = await scenePixels(page);
    await page.waitForTimeout(200);
    expect(await scenePixels(page)).toBe(pixels);
  }).toPass({ timeout: 5_000 });
  return pixels;
}

test("moves the weather picture while playing and holds it while paused", async ({ page }) => {
  await planDefaultTrip(page);
  const still = await settledScene(page);

  await page.getByRole("button", { name: "Play" }).click();
  await expect.poll(() => scenePixels(page)).not.toBe(still);
  await page.getByRole("button", { name: "Pause" }).click();
  await settledScene(page);
});

test("offers to show all routes once the map has moved away from them", async ({ page }) => {
  await planDefaultTrip(page);
  const showAll = page.getByRole("button", { name: "Show all routes" });
  await page.waitForTimeout(1_000); // the flight to the routes
  await expect(showAll).toBeHidden();

  const zoomIn = page.getByRole("button", { name: "Zoom in" });
  await zoomIn.click();
  await expect(showAll).toBeVisible();

  await showAll.click();
  await expect(showAll).toBeHidden();
  await expect(page.locator("#route-map")).toBeFocused();
});

test("suggests places while typing", async ({ page }) => {
  const origin = page.getByLabel("Origin");
  const destination = page.getByLabel("Destination");
  const options = page.getByRole("option");
  await expect(origin).toHaveValue("");

  // With the mouse.
  await origin.pressSequentially("den");
  await options.filter({ hasText: "Denver, CO" }).click();
  await expect(origin).toHaveValue("Denver, CO");
  await expect(origin).toBeFocused();
  await expect(options).toHaveCount(0);

  // With the keyboard: Escape closes the list, and Enter takes the highlighted place.
  await destination.pressSequentially("chi");
  await expect(options).toHaveText(["Chicago, IL"]);
  await page.keyboard.press("Escape");
  await expect(options).toHaveCount(0);
  await expect(destination).toHaveValue("chi");
  await destination.pressSequentially("c");
  await expect(options).toHaveText(["Chicago, IL"]);
  await page.keyboard.press("ArrowDown");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(destination).toHaveValue("Chicago, IL");
  await expect(page.getByRole("status")).toHaveText("");

  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("3 routes found. Route B is recommended.");
});

test("says what the place search is doing, and accepts what was typed", async ({ page }) => {
  const origin = page.getByLabel("Origin");
  const options = page.getByRole("option");
  const says = (text: string) => page.locator("p:not([aria-live])").filter({ hasText: text, visible: true });

  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await page.route("**/api/places/suggest/**", async (route) => {
    await held;
    await route.continue();
  });
  await origin.pressSequentially("de");
  await expect(says("Keep typing to see places")).toBeVisible();
  await origin.pressSequentially("n");
  await expect(says("Searching…")).toBeVisible();
  answer();
  await expect(options).toHaveText(["Denver, CO"]);
  await expect(says("Searching…")).toHaveCount(0);

  await origin.fill("Nowhere Special");
  await expect(says("No matching places")).toBeVisible();
  await options.filter({ hasText: "Use “Nowhere Special”" }).click();
  await expect(options).toHaveCount(0);
  await expect(origin).toHaveValue("Nowhere Special");

  await page.unroute("**/api/places/suggest/**");
  await page.route("**/api/places/suggest/**", (route) => route.abort());
  await origin.fill("Chicago");
  await expect(says("Suggestions aren't available right now")).toBeVisible();
  await expect(options).toHaveText(["Use “Chicago”"]);
});

test("starts a trip at the driver's own position", async ({ page, context }) => {
  const origin = page.getByLabel("Origin");
  const option = page.getByRole("option", { name: "Use my current location" });

  await page.getByLabel("Destination").focus();
  await expect(option).toHaveCount(0);

  // Without permission, the page says so and typing still works.
  await origin.click();
  await option.click();
  await expect(page.getByText(/^Your browser is blocking your location/)).toBeVisible();
  await origin.fill("x");
  await expect(page.getByText(/^Your browser is blocking your location/)).toHaveCount(0);
  await expect(option).toHaveCount(0);

  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 23.8103, longitude: 90.4125 });
  await origin.fill("");
  await option.click();
  await expect(page.getByText(/^Trips can only start in the United States/)).toBeVisible();

  await context.setGeolocation({ latitude: 39.74, longitude: -104.98 });
  await page.reload();
  await origin.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(origin).toHaveValue("Denver, CO");
});

test("clears the origin's error when the position arrives after a submit", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 39.74, longitude: -104.98 });
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await page.route("**/api/places/locate/", async (route) => {
    await held;
    await route.continue();
  });
  const origin = page.getByLabel("Origin");
  await origin.click();
  await page.getByRole("option", { name: "Use my current location" }).click();
  await page.getByRole("button", { name: "Find the safest route" }).click();
  await expect(origin).toHaveAccessibleDescription("Enter where the trip starts.");

  answer();
  await expect(origin).toHaveValue("Denver, CO");
  await expect(origin).toHaveAccessibleDescription("");
});

test("plans a trip when suggestions are not available", async ({ page }) => {
  await page.route("**/api/places/suggest/**", (route) => route.abort());
  await planDefaultTrip(page);
});

test("changes a place from the trip summary", async ({ page }) => {
  await planDefaultTrip(page);
  await page.getByRole("heading", { name: "Denver, CO to Chicago, IL" }).getByText("Chicago, IL").click();
  const destination = page.getByLabel("Destination");
  await expect(destination).toBeFocused();
  await page.keyboard.type("Omaha, NE"); // replaces the selected text
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Denver, CO to Omaha, NE" })).toBeVisible();
});

test("explains a long wait, until the plan arrives", async ({ page }) => {
  const message = page.getByText(/^Still working\./).filter({ visible: true }).first();
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await page.route("**/api/routes/plan/", async (route) => {
    await held;
    await route.continue();
  });
  await page.clock.install();
  await planTrip(page);
  await expect(page.getByRole("button", { name: "Finding routes…" })).toBeDisabled();
  await expect(message).toHaveCount(0);

  await page.clock.fastForward(9_000);
  await expect(message).toBeVisible();
  await expect(page.getByRole("status")).toHaveText(/^Still working\./);

  answer();
  await expect(page.getByRole("status")).toHaveText("3 routes found. Route B is recommended.");
  await expect(message).toHaveCount(0);
});

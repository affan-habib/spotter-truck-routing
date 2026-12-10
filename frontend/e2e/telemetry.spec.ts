import { gunzipSync } from "node:zlib";
import { expect, test, type Page, type Request } from "@playwright/test";
import { STUB_URL } from "./support/servers";
import { planDefaultTrip, planTrip } from "./support/trip";

const isVisit = (request: Request) => request.url().startsWith(`${STUB_URL}/posthog/`);
const isErrorReport = (request: Request) => request.url().startsWith(`${STUB_URL}/api/1/envelope/`);

function bodyOf(request: Request) {
  const body = request.postDataBuffer() ?? Buffer.alloc(0);
  return (body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body) : body).toString("utf8");
}

/** Collects everything the page sends to PostHog and Sentry, as text. */
function record(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (isVisit(request) || isErrorReport(request)) sent.push(`${request.url()}\n${bodyOf(request)}`);
  });
  return { text: () => sent.join("\n") };
}

test.beforeEach(async ({ page }) => {
  // PostHog does not count automated browsers.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
    Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => undefined });
  });
});

test("counts visits and planned trips without saying where they go", async ({ page }) => {
  const sent = record(page);
  await page.goto("/");
  await planDefaultTrip(page);
  await expect.poll(sent.text, { timeout: 15_000 }).toContain('"event":"trip_planned"');
  expect(sent.text()).toContain('"event":"$pageview"');

  await planTrip(page, { origin: "Atlantis, ZZ" });
  await expect.poll(sent.text, { timeout: 15_000 }).toContain('"event":"trip_plan_failed"');
  expect(sent.text()).toContain('"status":422');

  expect(sent.text()).not.toMatch(/Denver|Chicago|Atlantis/);
  expect(await page.context().cookies()).toEqual([]);
});

test("reports uncaught errors without the trip", async ({ page }) => {
  const sent = record(page);
  await page.goto("/");
  await planDefaultTrip(page);
  // A click on a place, which Sentry would keep as the trail to the error if it recorded clicks.
  await page.getByTitle(/Denver/).first().click();
  await page.evaluate(() => void setTimeout(() => { throw new Error("thrown by a test"); }));
  await expect.poll(sent.text, { timeout: 15_000 }).toContain("thrown by a test");

  expect(sent.text()).not.toMatch(/Denver|Chicago/);
});

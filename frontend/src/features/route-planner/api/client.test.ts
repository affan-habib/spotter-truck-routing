import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlanRequest } from "./types";

const trip: PlanRequest = {
  origin: "Denver, CO",
  destination: "Chicago, IL",
  departure_time: "2026-12-10T14:00:00.000Z",
  load_weight_lb: 36000,
  sample_interval_miles: 25,
};

/** The API address is read when the module loads, so each test loads a fresh copy. */
async function loadClient(apiUrl = "https://api.test/api/") {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_URL", apiUrl);
  return import("./client");
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** A fetch that never answers and rejects when its signal aborts, like the real one. */
const hangingFetch = vi.fn(
  (_url: string, init: RequestInit) =>
    new Promise<Response>((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    }),
);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("planRoutes", () => {
  it("posts the trip as JSON and returns the plan", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ routes: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const { planRoutes } = await loadClient();

    await expect(planRoutes(trip)).resolves.toEqual({ routes: [] });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.test/api/routes/plan/");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual(trip);
  });

  it("shows the API's own message for a rejected trip, which retrying cannot fix", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ detail: "We couldn't find “Atlantis”." }, 422)));
    const { planRoutes } = await loadClient();

    await expect(planRoutes(trip)).rejects.toMatchObject({
      message: "We couldn't find “Atlantis”.",
      retryable: false,
    });
  });

  it("offers a retry when the service is busy", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ detail: "TomTom is busy." }, 503)));
    const { planRoutes } = await loadClient();

    await expect(planRoutes(trip)).rejects.toMatchObject({ message: "TomTom is busy.", retryable: true });
  });

  it("explains an error page that is not JSON by its status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>Bad gateway</html>", { status: 502 })));
    const { planRoutes } = await loadClient();

    await expect(planRoutes(trip)).rejects.toMatchObject({
      message: "The planning service returned an error (502). Try again.",
      retryable: true,
    });
  });

  it("reports a network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const { planRoutes } = await loadClient();

    await expect(planRoutes(trip)).rejects.toMatchObject({
      message: expect.stringContaining("Could not reach the planning service"),
      retryable: true,
    });
  });

  it("passes a cancellation through without an error message", async () => {
    vi.stubGlobal("fetch", hangingFetch);
    const { planRoutes } = await loadClient();
    const controller = new AbortController();

    const pending = planRoutes(trip, controller.signal);
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });

  it("gives up when the plan takes too long", async () => {
    const clock = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(clock.signal);
    vi.stubGlobal("fetch", hangingFetch);
    const { planRoutes } = await loadClient();

    const pending = planRoutes(trip, new AbortController().signal);
    clock.abort(new DOMException("The operation timed out.", "TimeoutError"));

    await expect(pending).rejects.toThrow("Planning took too long. Try again in a moment.");
  });

  it("says so when no API address is configured", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const { planRoutes } = await loadClient("");

    await expect(planRoutes(trip)).rejects.toMatchObject({
      message: expect.stringContaining("not connected to the planning service"),
      retryable: false,
    });
  });
});

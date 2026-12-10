import { afterEach, describe, expect, it, vi } from "vitest";

vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.test/api");
const { placeAt, suggestPlaces } = await import("./places");

const answer = (body: unknown, status = 200) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
const suggest = () => suggestPlaces("st. l", new AbortController().signal);

afterEach(() => vi.unstubAllGlobals());

describe("suggestPlaces", () => {
  it("asks the API and returns the names, and keeps the text out of the URL", async () => {
    answer({ suggestions: ["St. Louis, MO", 7] });
    expect(await suggest()).toEqual(["St. Louis, MO"]);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("https://api.test/api/places/suggest/");
    expect(init).toMatchObject({ method: "POST", body: '{"q":"st. l"}' });
  });

  it("returns null instead of throwing when the service fails", async () => {
    answer({ detail: "Busy" }, 503);
    expect(await suggest()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    expect(await suggest()).toBeNull();
  });
});

describe("placeAt", () => {
  const locate = () => placeAt(39.74, -104.99, new AbortController().signal);

  it("returns the name of the place, and keeps the position out of the URL", async () => {
    answer({ name: "Denver, CO" });
    expect(await locate()).toEqual({ name: "Denver, CO" });
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("https://api.test/api/places/locate/");
  });

  it("passes on why a position cannot be used, and hides other failures", async () => {
    answer({ detail: "Trips can only start in the United States." }, 422);
    expect(await locate()).toEqual({ message: "Trips can only start in the United States." });
    answer({ detail: "TomTom is busy" }, 503);
    expect(await locate()).toEqual({ message: expect.stringMatching(/^We couldn't look up your location/) });
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";

vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.test/api");
const { suggestPlaces } = await import("./places");

const answer = (body: unknown, status = 200) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
const suggest = () => suggestPlaces("st. l", new AbortController().signal);

afterEach(() => vi.unstubAllGlobals());

describe("suggestPlaces", () => {
  it("asks the API and returns the names", async () => {
    answer({ suggestions: ["St. Louis, MO", 7] });
    expect(await suggest()).toEqual(["St. Louis, MO"]);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("https://api.test/api/places/suggest/?q=st.+l");
  });

  it("gives no suggestions instead of an error when the service fails", async () => {
    answer({ detail: "Busy" }, 503);
    expect(await suggest()).toEqual([]);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    expect(await suggest()).toEqual([]);
  });
});

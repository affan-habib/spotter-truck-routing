import { API_URL } from "./client";

/** Shorter input matches too many places; the API returns none for it either. */
export const MIN_SUGGEST_LENGTH = 3;
const SUGGEST_TIMEOUT_MS = 5_000;
const LOCATE_TIMEOUT_MS = 10_000;

/**
 * Place names for a partly typed origin or destination, or `null` when the search failed. It
 * never throws: suggestions are a convenience, since any place can be typed in full.
 */
export async function suggestPlaces(text: string, signal: AbortSignal): Promise<string[] | null> {
  if (!API_URL) return null;
  try {
    const res = await fetch(`${API_URL}/places/suggest/`, {
      method: "POST", // keeps what is typed out of the URL, and so out of access logs
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ q: text }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(SUGGEST_TIMEOUT_MS)]),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { suggestions?: unknown };
    return Array.isArray(body.suggestions) ? body.suggestions.filter((name) => typeof name === "string") : null;
  } catch {
    return null;
  }
}

/** A named place, or a message that says why there is none. */
export type Located = { name: string } | { message: string };

const LOCATE_FAILED: Located = { message: "We couldn't look up your location right now. Type a place instead." };

/** The name of the place at the driver's position. It never throws, like the suggestions. */
export async function placeAt(lat: number, lng: number, signal: AbortSignal): Promise<Located> {
  if (!API_URL) return LOCATE_FAILED;
  try {
    const res = await fetch(`${API_URL}/places/locate/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ lat, lng }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(LOCATE_TIMEOUT_MS)]),
    });
    const body = (await res.json()) as { name?: unknown; detail?: unknown };
    if (res.ok && typeof body.name === "string") return { name: body.name };
    // 422: the position is outside the United States, and the API says so.
    return res.status === 422 && typeof body.detail === "string" ? { message: body.detail } : LOCATE_FAILED;
  } catch {
    return LOCATE_FAILED;
  }
}

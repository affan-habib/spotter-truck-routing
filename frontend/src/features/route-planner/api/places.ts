import { API_URL } from "./client";

/** Shorter input matches too many places; the API returns none for it either. */
export const MIN_SUGGEST_LENGTH = 3;
const SUGGEST_TIMEOUT_MS = 5_000;

/**
 * Place names for a partly typed origin or destination, or `null` when the search failed. It
 * never throws: suggestions are a convenience, since any place can be typed in full.
 */
export async function suggestPlaces(text: string, signal: AbortSignal): Promise<string[] | null> {
  if (!API_URL) return null;
  try {
    const res = await fetch(`${API_URL}/places/suggest/?${new URLSearchParams({ q: text })}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(SUGGEST_TIMEOUT_MS)]),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { suggestions?: unknown };
    return Array.isArray(body.suggestions) ? body.suggestions.filter((name) => typeof name === "string") : null;
  } catch {
    return null;
  }
}

import { API_URL } from "./client";

/** Shorter input matches too many places; the API returns none for it either. */
export const MIN_SUGGEST_LENGTH = 3;
const SUGGEST_TIMEOUT_MS = 5_000;

/**
 * Place names for a partly typed origin or destination. Suggestions are a convenience, since any
 * place can be typed in full, so a failure gives none instead of an error.
 */
export async function suggestPlaces(text: string, signal: AbortSignal): Promise<string[]> {
  if (!API_URL) return [];
  try {
    const res = await fetch(`${API_URL}/places/suggest/?${new URLSearchParams({ q: text })}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(SUGGEST_TIMEOUT_MS)]),
    });
    if (!res.ok) return [];
    const body = (await res.json()) as { suggestions?: unknown };
    return Array.isArray(body.suggestions) ? body.suggestions.filter((name) => typeof name === "string") : [];
  } catch {
    return [];
  }
}

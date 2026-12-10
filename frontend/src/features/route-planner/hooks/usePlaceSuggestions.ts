"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MIN_SUGGEST_LENGTH, suggestPlaces } from "../api/places";

/** Waits for a pause in typing, so a name costs a request or two instead of one per letter. */
const TYPING_PAUSE_MS = 250;

/** Place suggestions for a text field: at most one search at a time, and only for the latest text. */
export function usePlaceSuggestions() {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const timerRef = useRef<number | undefined>(undefined);
  const controllerRef = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    window.clearTimeout(timerRef.current);
    controllerRef.current?.abort();
  }, []);
  useEffect(() => cancel, [cancel]);

  const search = useCallback((text: string) => {
    cancel();
    const query = text.trim();
    if (query.length < MIN_SUGGEST_LENGTH) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    timerRef.current = window.setTimeout(async () => {
      const names = await suggestPlaces(query, controller.signal);
      // Offering exactly what is already typed helps no one.
      const useful = names.filter((name) => name.toLowerCase() !== query.toLowerCase());
      if (!controller.signal.aborted) setSuggestions(useful);
    }, TYPING_PAUSE_MS);
  }, [cancel]);

  /** Closes the list and drops a search that is still running. */
  const clear = useCallback(() => {
    cancel();
    setSuggestions([]);
  }, [cancel]);

  return { suggestions, search, clear };
}

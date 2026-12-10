"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MIN_SUGGEST_LENGTH, suggestPlaces } from "../api/places";

/** Waits for a pause in typing, so a name costs a request or two instead of one per letter. */
const TYPING_PAUSE_MS = 250;

export type SuggestionStatus =
  /** Nothing to show: the field is empty, or a place was chosen. */
  | "closed"
  /** Too few letters to search for. */
  | "short"
  | "searching"
  | "found"
  | "none"
  | "failed";

interface State {
  status: SuggestionStatus;
  /** Stays in place while the next search runs, so the list does not flicker. */
  names: string[];
}

const CLOSED: State = { status: "closed", names: [] };

/** Place suggestions for a text field: at most one search at a time, and only for the latest text. */
export function usePlaceSuggestions() {
  const [state, setState] = useState(CLOSED);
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
      setState(query ? { status: "short", names: [] } : CLOSED);
      return;
    }
    setState((current) => ({ status: "searching", names: current.names }));
    const controller = new AbortController();
    controllerRef.current = controller;
    timerRef.current = window.setTimeout(async () => {
      const names = await suggestPlaces(query, controller.signal);
      if (controller.signal.aborted) return;
      if (names === null) return setState({ status: "failed", names: [] });
      // Offering exactly what is already typed helps no one.
      const others = names.filter((name) => name.toLowerCase() !== query.toLowerCase());
      if (others.length > 0) setState({ status: "found", names: others });
      else setState(names.length > 0 ? CLOSED : { status: "none", names: [] });
    }, TYPING_PAUSE_MS);
  }, [cancel]);

  /** Closes the list and drops a search that is still running. */
  const close = useCallback(() => {
    cancel();
    setState(CLOSED);
  }, [cancel]);

  return { ...state, search, close };
}

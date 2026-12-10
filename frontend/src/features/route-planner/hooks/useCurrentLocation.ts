"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { placeAt } from "../api/places";

const POSITION: PositionOptions = { timeout: 15_000, maximumAge: 5 * 60_000 };

interface State {
  locating: boolean;
  /** Why the location could not be used. */
  problem: string | null;
}

const IDLE: State = { locating: false, problem: null };

/** Asks the browser for the driver's position and names the place there. */
export function useCurrentLocation(onFound: (name: string) => void) {
  const [state, setState] = useState(IDLE);
  const controllerRef = useRef<AbortController | null>(null);

  /** Drops a search that is still running, and its problem. */
  const reset = useCallback(() => {
    controllerRef.current?.abort();
    setState(IDLE);
  }, []);
  useEffect(() => () => controllerRef.current?.abort(), []);

  function locate() {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ locating: true, problem: null });
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        if (controller.signal.aborted) return;
        const result = await placeAt(coords.latitude, coords.longitude, controller.signal);
        if (controller.signal.aborted) return;
        if ("name" in result) {
          setState(IDLE);
          onFound(result.name);
        } else {
          setState({ locating: false, problem: result.message });
        }
      },
      (error) => {
        if (controller.signal.aborted) return;
        setState({
          locating: false,
          problem: error.code === error.PERMISSION_DENIED
            ? "Your browser is blocking your location. Allow it for this site, or type a place instead."
            : "We couldn't find your location. Type a place instead.",
        });
      },
      POSITION,
    );
  }

  return { ...state, locate, reset };
}

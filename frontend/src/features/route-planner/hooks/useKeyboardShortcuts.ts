"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { isTextEntryTarget, normalizeShortcutKey, type ShortcutKey } from "../lib/shortcuts";

/** Return `false` when the shortcut does not apply right now, so the key keeps its default. */
export type ShortcutHandlers = Partial<Record<ShortcutKey, () => boolean | void>>;

/**
 * Single-key shortcuts on the document. They are ignored while typing in a field, with
 * Ctrl/Alt/⌘ held, during IME composition, or while a modal dialog is open.
 */
export function useKeyboardShortcuts(handlers: ShortcutHandlers, enabled: boolean) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTextEntryTarget(event.target)) return;
      if (document.querySelector("dialog[open]")) return;
      const handler = handlersRef.current[normalizeShortcutKey(event.key) as ShortcutKey];
      if (handler && handler() !== false) event.preventDefault();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}

// ---------- "single-key shortcuts on/off" preference (WCAG 2.1.4) ----------

const STORAGE_KEY = "truck-routing:shortcuts-enabled";
const listeners = new Set<() => void>();
/** Used when localStorage is unavailable (e.g. blocked), so the toggle still works for the page. */
let fallbackEnabled = true;

function readEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "false";
  } catch {
    return fallbackEnabled;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useShortcutsEnabled(): [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(subscribe, readEnabled, () => true);
  const setEnabled = (next: boolean) => {
    fallbackEnabled = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // storage blocked: `fallbackEnabled` keeps the choice for this page
    }
    listeners.forEach((l) => l());
  };
  return [enabled, setEnabled];
}

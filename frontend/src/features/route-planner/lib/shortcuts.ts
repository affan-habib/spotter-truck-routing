/** Single source for the shortcut keys and their help text. Keys are `KeyboardEvent.key` values. */
export const SHORTCUTS = [
  { keys: ["?"], description: "Show keyboard shortcuts" },
  { keys: ["/"], description: "Edit the origin" },
  { keys: ["1", "2", "3"], description: "Select a route by rank (1 is the recommended route)" },
  { keys: ["[", "]"], description: "Move the truck and the forecast one hour back or forward" },
  { keys: ["p"], description: "Play or pause the trip" },
  { keys: ["h"], description: "Show or hide the weather heatmap" },
  { keys: ["f"], description: "Show all routes on the map" },
  { keys: ["m"], description: "Move focus to the map (then arrow keys pan, + and − zoom)" },
] as const;

export type ShortcutKey = (typeof SHORTCUTS)[number]["keys"][number];

const NON_TEXT_INPUT_TYPES = new Set([
  "button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit",
]);

/**
 * True when keystrokes belong to the focused element (text fields, selects, editable content),
 * so single-key shortcuts must not fire. Duck-typed so it is testable without a DOM.
 */
export function isTextEntryTarget(target: unknown): boolean {
  const el = target as { tagName?: unknown; type?: unknown; isContentEditable?: unknown } | null;
  if (!el || typeof el.tagName !== "string") return false;
  if (el.isContentEditable === true) return true;
  const tag = el.tagName.toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;
  const type = typeof el.type === "string" ? el.type.toLowerCase() : "text";
  return !NON_TEXT_INPUT_TYPES.has(type);
}

/** Letters are matched case-insensitively so Caps Lock does not disable them. */
export function normalizeShortcutKey(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key;
}

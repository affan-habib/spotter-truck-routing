import { describe, expect, it } from "vitest";
import { isTextEntryTarget, normalizeShortcutKey, SHORTCUTS } from "./shortcuts";

describe("keyboard shortcuts", () => {
  it("ignores keystrokes meant for text entry", () => {
    expect(isTextEntryTarget({ tagName: "INPUT", type: "text" })).toBe(true);
    expect(isTextEntryTarget({ tagName: "INPUT", type: "number" })).toBe(true);
    expect(isTextEntryTarget({ tagName: "INPUT", type: "datetime-local" })).toBe(true);
    expect(isTextEntryTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isTextEntryTarget({ tagName: "SELECT" })).toBe(true);
    expect(isTextEntryTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });

  it("allows shortcuts from buttons, radios, sliders and the page", () => {
    expect(isTextEntryTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isTextEntryTarget({ tagName: "INPUT", type: "radio" })).toBe(false);
    expect(isTextEntryTarget({ tagName: "INPUT", type: "range" })).toBe(false);
    expect(isTextEntryTarget({ tagName: "INPUT", type: "checkbox" })).toBe(false);
    expect(isTextEntryTarget({ tagName: "BODY" })).toBe(false);
    expect(isTextEntryTarget(null)).toBe(false);
  });

  it("matches letters regardless of Caps Lock", () => {
    expect(normalizeShortcutKey("P")).toBe("p");
    expect(normalizeShortcutKey("?")).toBe("?");
    expect(normalizeShortcutKey("ArrowLeft")).toBe("ArrowLeft");
  });

  it("assigns each key to one shortcut only", () => {
    const keys = SHORTCUTS.flatMap((s) => s.keys);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

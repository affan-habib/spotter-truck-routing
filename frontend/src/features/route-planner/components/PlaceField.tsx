"use client";

import { useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { usePlaceSuggestions, type SuggestionStatus } from "../hooks/usePlaceSuggestions";

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputRef: Ref<HTMLInputElement>;
  /** The id, styling and error attributes shared by every field of the form. */
  fieldProps: InputHTMLAttributes<HTMLInputElement> & { id: string };
  error: ReactNode;
}

/** What the popup says when it has no places to offer. */
const MESSAGE: Partial<Record<SuggestionStatus, string>> = {
  short: "Keep typing to see places",
  searching: "Searching…",
  none: "No matching places",
  failed: "Suggestions aren't available right now",
};

/**
 * A place, typed freely or picked from suggestions: the WAI-ARIA combobox pattern with a listbox
 * popup. Focus stays in the input. Enter takes the highlighted suggestion, or submits the form
 * when there is none, so the suggestions never get in the way of typing.
 */
export function PlaceField({ label, value, onChange, inputRef, fieldProps, error }: Props) {
  const { status, names, search, close: closeSuggestions } = usePlaceSuggestions();
  const [active, setActive] = useState(-1);
  // Without a match, what was typed can still be used: the planner looks it up in full.
  const typed = value.trim();
  const options = status === "none" || status === "failed" ? [{ name: typed, label: `Use “${typed}”` }]
    : names.map((name) => ({ name, label: name }));
  const open = options.length > 0;
  const message = names.length > 0 ? undefined : MESSAGE[status];
  const listId = `${fieldProps.id}-suggestions`;
  const optionId = (i: number) => `${listId}-${i}`;

  function close() {
    closeSuggestions();
    setActive(-1);
  }

  function pick(name: string) {
    onChange(name);
    close();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      if (open && active >= 0) {
        e.preventDefault();
        pick(options[active].name);
      } else {
        close();
      }
    } else if (e.key === "Escape" && status !== "closed") {
      e.preventDefault();
      close();
    } else if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      // -1 is the input itself, so the arrow keys pass through "no suggestion" at both ends.
      const positions = options.length + 1;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive(((active + 1 + step + positions) % positions) - 1);
    }
  }

  return (
    <div className="relative">
      <label htmlFor={fieldProps.id} className="block text-sm font-medium text-ink">{label}</label>
      <input {...fieldProps} ref={inputRef} value={value} placeholder="City, address or ZIP code" required
        autoComplete="off" autoCorrect="off" spellCheck={false}
        role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(-1);
          search(e.target.value);
        }}
        onKeyDown={handleKeyDown}
        onBlur={close} />
      <div hidden={status === "closed"}
        className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-neutral-200 bg-white py-1 shadow-lg">
        {message && (
          <p className="flex min-h-11 items-center gap-2.5 px-3 text-sm text-neutral-600">
            {status === "searching" && (
              <span aria-hidden className="size-4 shrink-0 rounded-full border-2 border-neutral-300 border-t-ink motion-safe:animate-spin" />
            )}
            {message}
          </p>
        )}
        <ul id={listId} role="listbox" aria-label="Suggested places" hidden={!open}>
          {options.map(({ name, label: text }, i) => (
            <li key={text} id={optionId(i)} role="option" aria-selected={i === active}
              onPointerDown={(e) => e.preventDefault() /* keeps the focus in the input */}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(name)}
              className={`flex min-h-11 cursor-pointer items-center px-3 py-2 text-sm leading-snug text-ink
                ${i === active ? "bg-neutral-100" : "hover:bg-neutral-50"}`}>
              {text}
            </li>
          ))}
        </ul>
      </div>
      <p aria-live="polite" className="sr-only">
        {message ?? (open ? `${options.length} suggested ${options.length === 1 ? "place" : "places"}. Use the arrow keys to choose.` : "")}
      </p>
      {error}
    </div>
  );
}

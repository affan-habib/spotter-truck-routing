"use client";

import { useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { usePlaceSuggestions } from "../hooks/usePlaceSuggestions";

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputRef: Ref<HTMLInputElement>;
  /** The id, styling and error attributes shared by every field of the form. */
  fieldProps: InputHTMLAttributes<HTMLInputElement> & { id: string };
  error: ReactNode;
}

/**
 * A place, typed freely or picked from suggestions: the WAI-ARIA combobox pattern with a listbox
 * popup. Focus stays in the input. Enter takes the highlighted suggestion, or submits the form
 * when there is none, so the suggestions never get in the way of typing.
 */
export function PlaceField({ label, value, onChange, inputRef, fieldProps, error }: Props) {
  const { suggestions, search, clear } = usePlaceSuggestions();
  const [active, setActive] = useState(-1);
  const open = suggestions.length > 0;
  const listId = `${fieldProps.id}-suggestions`;
  const optionId = (i: number) => `${listId}-${i}`;

  function close() {
    clear();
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
        pick(suggestions[active]);
      } else {
        close();
      }
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      close();
    } else if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      // -1 is the input itself, so the arrow keys pass through "no suggestion" at both ends.
      const positions = suggestions.length + 1;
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
      <ul id={listId} role="listbox" aria-label="Suggested places" hidden={!open}
        className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-neutral-200 bg-white py-1 shadow-lg">
        {suggestions.map((name, i) => (
          <li key={name} id={optionId(i)} role="option" aria-selected={i === active}
            onPointerDown={(e) => e.preventDefault() /* keeps the focus in the input */}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(name)}
            className={`flex min-h-11 cursor-pointer items-center px-3 py-2 text-sm leading-snug text-ink
              ${i === active ? "bg-neutral-100" : "hover:bg-neutral-50"}`}>
            {name}
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="sr-only">
        {open ? `${suggestions.length} suggested ${suggestions.length === 1 ? "place" : "places"}. Use the arrow keys to choose.` : ""}
      </p>
      {error}
    </div>
  );
}

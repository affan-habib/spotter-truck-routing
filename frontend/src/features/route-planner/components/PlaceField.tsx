"use client";

import { useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { useCurrentLocation } from "../hooks/useCurrentLocation";
import { usePlaceSuggestions, type SuggestionStatus } from "../hooks/usePlaceSuggestions";
import { FieldIcon } from "./FieldIcon";

interface Props {
  label: string;
  icon: "origin" | "destination";
  value: string;
  onChange: (value: string) => void;
  inputRef: Ref<HTMLInputElement>;
  /** The id, styling and error attributes shared by every field of the form. */
  fieldProps: InputHTMLAttributes<HTMLInputElement> & { id: string };
  error: ReactNode;
  /** Offers the driver's own position while the field is empty. */
  offerLocation?: boolean;
}

interface Option {
  key: string;
  label: string;
  pick: () => void;
  icon?: ReactNode;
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
export function PlaceField({ label, icon, value, onChange, inputRef, fieldProps, error, offerLocation = false }: Props) {
  const { status, names, search, close: closeSuggestions } = usePlaceSuggestions();
  const [active, setActive] = useState(-1);
  const location = useCurrentLocation(onChange);
  const [offering, setOffering] = useState(false);
  /** The position is offered only while there is nothing in the field. */
  const offerFor = (text: string) => setOffering(offerLocation && text === "" && !location.locating);

  // Without a match, what was typed can still be used: the planner looks it up in full.
  const typed = value.trim();
  const places = status === "none" || status === "failed" ? [{ name: typed, label: `Use “${typed}”` }]
    : names.map((name) => ({ name, label: name }));
  const options: Option[] = offering
    ? [{ key: "location", label: "Use my current location", pick: chooseLocation, icon: <LocationIcon /> }]
    : places.map(({ name, label: text }) => ({ key: text, label: text, pick: () => pick(name) }));
  const open = options.length > 0;
  const message = names.length > 0 ? undefined : MESSAGE[status];
  const listId = `${fieldProps.id}-suggestions`;
  const optionId = (i: number) => `${listId}-${i}`;

  function close() {
    closeSuggestions();
    setOffering(false);
    setActive(-1);
  }

  function pick(name: string) {
    onChange(name);
    close();
  }

  function chooseLocation() {
    close();
    location.locate();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      if (open && active >= 0) {
        e.preventDefault();
        options[active].pick();
      } else {
        close();
      }
    } else if (e.key === "Escape" && (offering || status !== "closed")) {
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
      <FieldIcon icon={icon}>
        <input {...fieldProps} ref={inputRef} value={value} placeholder={location.locating ? "Finding your location…" : "City, address or ZIP code"} required
          autoComplete="off" autoCorrect="off" spellCheck={false}
          role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
          aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
          onChange={(e) => {
            onChange(e.target.value);
            setActive(-1);
            search(e.target.value);
            location.reset();
            offerFor(e.target.value);
          }}
          onFocus={() => offerFor(value)}
          onClick={() => offerFor(value)}
          onKeyDown={handleKeyDown}
          onBlur={close} />
      </FieldIcon>
      <div hidden={status === "closed" && !offering}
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
          {options.map(({ key, label: text, pick: choose, icon: optionIcon }, i) => (
            <li key={key} id={optionId(i)} role="option" aria-selected={i === active}
              onPointerDown={(e) => e.preventDefault() /* keeps the focus in the input */}
              onMouseDown={(e) => e.preventDefault()}
              onClick={choose}
              className={`flex min-h-11 cursor-pointer items-center gap-2.5 px-3 py-2 text-sm leading-snug text-ink
                ${i === active ? "bg-neutral-100" : "hover:bg-neutral-50"}`}>
              {optionIcon}
              {text}
            </li>
          ))}
        </ul>
      </div>
      <p aria-live="polite" className="sr-only">
        {location.locating ? "Finding your location…" : message ?? (offering ? "Use my current location is available. Use the arrow keys to choose it." : open ? `${options.length} suggested ${options.length === 1 ? "place" : "places"}. Use the arrow keys to choose.` : "")}
      </p>
      {location.problem ? <p role="alert" className="mt-1 text-sm leading-snug text-neutral-600">{location.problem}</p> : error}
    </div>
  );
}

function LocationIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden
      className="shrink-0 text-accent">
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14z" />
      <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

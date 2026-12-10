"use client";

import { use, useId, useRef, useState, type FormEvent } from "react";
import { browser } from "react-dom";
import type { PlanRequest, SampleInterval } from "../api/types";
import { MAX_LOAD_LB, validateTrip, type TripErrors, type TripField } from "../lib/tripForm";
import { DepartureField } from "./DepartureField";
import { FieldIcon } from "./FieldIcon";
import { IntervalField } from "./IntervalField";
import { PlaceField } from "./PlaceField";

interface Props {
  pending: boolean;
  onSubmit: (req: PlanRequest) => void;
  /** Receive the place inputs, so the page can focus them from the trip summary and the "/" shortcut. */
  originRef?: (el: HTMLInputElement | null) => void;
  destinationRef?: (el: HTMLInputElement | null) => void;
}

// 16px text on small screens stops iOS Safari from zooming into a focused field.
const inputClass =
  "block min-h-12 w-full rounded-lg border-2 border-transparent bg-neutral-100 pl-10 pr-3 text-base font-normal text-ink " +
  "placeholder:text-neutral-600 lg:min-h-11 lg:text-sm focus:border-accent focus:bg-white focus:outline-none aria-[invalid=true]:border-red-600 data-invalid:border-red-600";

export function PlannerForm({ pending, onSubmit, originRef, destinationRef }: Props) {
  // The departure choices start at the current time in the viewer's time zone, which only the
  // browser knows.
  use(browser("The departure choices use the viewer's local clock."));

  const id = useId();
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [departure, setDeparture] = useState<number | null>(null);
  const [load, setLoad] = useState("36000");
  const [interval, setSampleInterval] = useState<SampleInterval>(25);
  const [errors, setErrors] = useState<TripErrors>({});
  const fieldRefs = useRef<Partial<Record<TripField, HTMLInputElement | HTMLButtonElement | null>>>({});

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const next = validateTrip({ origin, destination, departure, load });
    setErrors(next);
    const firstInvalid = (["origin", "destination", "departure", "load"] as const).find((f) => next[f]);
    if (firstInvalid) {
      fieldRefs.current[firstInvalid]?.focus();
      return;
    }
    onSubmit({
      origin: origin.trim(),
      destination: destination.trim(),
      departure_time: new Date(departure ?? Date.now()).toISOString(),
      load_weight_lb: Math.round(Number(load)),
      sample_interval_miles: interval,
    });
  }

  /**
   * Editing a field clears its error; the next submit validates again. The errors are read when
   * they are updated, because the current location can arrive after a submit that it started before.
   */
  function edit<T>(field: TripField, set: (value: T) => void, value: T) {
    set(value);
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  }

  const fieldProps = (field: TripField) => ({
    id: `${id}-${field}`,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${id}-${field}-error` : undefined,
    className: inputClass,
  });
  const errorText = (field: TripField) =>
    errors[field] && (
      <p id={`${id}-${field}-error`} className="mt-1 text-sm font-normal text-red-700">{errors[field]}</p>
    );

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="sr-only">Plan a trip</h2>
      <div className="grid gap-3">
        <PlaceField label="Origin" icon="origin" offerLocation value={origin} onChange={(value) => edit("origin", setOrigin, value)}
          fieldProps={fieldProps("origin")} error={errorText("origin")}
          inputRef={(el) => {
            fieldRefs.current.origin = el;
            originRef?.(el);
          }} />
        <PlaceField label="Destination" icon="destination" value={destination} onChange={(value) => edit("destination", setDestination, value)}
          fieldProps={fieldProps("destination")} error={errorText("destination")}
          inputRef={(el) => {
            fieldRefs.current.destination = el;
            destinationRef?.(el);
          }} />
      </div>
      <DepartureField value={departure} onChange={(value) => edit("departure", setDeparture, value)}
        id={`${id}-departure`} className={inputClass} error={errorText("departure")} errorId={`${id}-departure-error`}
        buttonRef={(el) => { fieldRefs.current.departure = el; }} />
      <label className="block text-sm font-medium text-ink">
        Load weight (lb)
        <FieldIcon icon="load">
          <input {...fieldProps("load")} type="number" inputMode="numeric" min={1} max={MAX_LOAD_LB} step={500}
            value={load} required onChange={(e) => edit("load", setLoad, e.target.value)}
            ref={(el) => { fieldRefs.current.load = el; }} />
        </FieldIcon>
        {errorText("load")}
      </label>
      <IntervalField value={interval} onChange={setSampleInterval} />
      <button type="submit" disabled={pending}
        className="h-11 w-full rounded-lg bg-accent px-4 text-sm font-medium text-white hover:bg-accent-dark focus-ring lg:h-10
          disabled:cursor-wait disabled:opacity-70">
        {pending ? "Finding routes…" : "Find the safest route"}
      </button>
    </form>
  );
}

/**
 * Shown until the browser can fill in the form. It has the form's labels and the
 * same heights, so nothing below it moves when the form replaces it.
 */
export function PlannerFormSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="grid gap-3">
        <SkeletonField label="Origin" />
        <SkeletonField label="Destination" />
      </div>
      <SkeletonField label="Departure" />
      <SkeletonField label="Load weight (lb)" />
      <p className="flex min-h-9 items-center text-sm text-neutral-600">Weather every</p>
      <div className="h-11 rounded-lg bg-accent/60 lg:h-10" />
    </div>
  );
}

function SkeletonField({ label }: { label: string }) {
  return (
    <div className="text-sm font-medium text-ink">
      {label}
      <div className="mt-1 h-12 rounded-lg bg-neutral-100 motion-safe:animate-pulse lg:h-11" />
    </div>
  );
}

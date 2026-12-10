"use client";

import { use, useId, useRef, useState, type FormEvent } from "react";
import { browser } from "react-dom";
import { SAMPLE_INTERVALS, type PlanRequest, type SampleInterval } from "../api/types";
import { MAX_LOAD_LB, validateTrip, type TripErrors, type TripField } from "../lib/tripForm";
import { DepartureField } from "./DepartureField";
import { PlaceField } from "./PlaceField";
import { SegmentedControl } from "./SegmentedControl";

interface Props {
  pending: boolean;
  onSubmit: (req: PlanRequest) => void;
  /** Receive the place inputs, so the page can focus them from the trip summary and the "/" shortcut. */
  originRef?: (el: HTMLInputElement | null) => void;
  destinationRef?: (el: HTMLInputElement | null) => void;
}

// 16px text on small screens stops iOS Safari from zooming into a focused field.
const inputClass =
  "mt-1 block min-h-12 w-full rounded-lg border-2 border-transparent bg-neutral-100 px-3 text-base font-normal text-ink " +
  "placeholder:text-neutral-500 lg:min-h-11 lg:text-sm focus:border-ink focus:bg-white focus:outline-none aria-[invalid=true]:border-red-600";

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
  const fieldRefs = useRef<Partial<Record<TripField, HTMLInputElement | HTMLSelectElement | null>>>({});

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

  /** Editing a field clears its error; the next submit validates again. */
  function edit<T>(field: TripField, set: (value: T) => void, value: T) {
    set(value);
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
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
      <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight text-ink">Plan a trip</h2>
      <div className="grid gap-3">
        <PlaceField label="Origin" value={origin} onChange={(value) => edit("origin", setOrigin, value)}
          fieldProps={fieldProps("origin")} error={errorText("origin")}
          inputRef={(el) => {
            fieldRefs.current.origin = el;
            originRef?.(el);
          }} />
        <PlaceField label="Destination" value={destination} onChange={(value) => edit("destination", setDestination, value)}
          fieldProps={fieldProps("destination")} error={errorText("destination")}
          inputRef={(el) => {
            fieldRefs.current.destination = el;
            destinationRef?.(el);
          }} />
      </div>
      <DepartureField value={departure} onChange={(value) => edit("departure", setDeparture, value)}
        fieldProps={fieldProps("departure")} error={errorText("departure")}
        timeRef={(el) => { fieldRefs.current.departure = el; }} />
      <label className="block text-sm font-medium text-ink">
        Load weight (lb)
        <input {...fieldProps("load")} type="number" inputMode="numeric" min={1} max={MAX_LOAD_LB} step={500}
          value={load} required onChange={(e) => edit("load", setLoad, e.target.value)}
          ref={(el) => { fieldRefs.current.load = el; }} />
        {errorText("load")}
      </label>
      <SegmentedControl legend="Check the weather every" name={`${id}-interval`} value={interval} onChange={setSampleInterval}
        options={SAMPLE_INTERVALS.map((miles) => ({ value: miles, label: `${miles} miles` }))} />
      <button type="submit" disabled={pending}
        className="h-11 w-full rounded-lg bg-ink px-4 text-sm font-medium text-white hover:bg-neutral-700 focus-ring lg:h-10
          disabled:cursor-wait disabled:opacity-70">
        {pending ? "Planning routes…" : "Plan routes"}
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
      <p className="text-lg font-semibold tracking-tight text-ink">Plan a trip</p>
      <div className="grid gap-3">
        <SkeletonField label="Origin" />
        <SkeletonField label="Destination" />
      </div>
      <SkeletonField label="Departure" choices />
      <SkeletonField label="Load weight (lb)" />
      <SkeletonField label="Check the weather every" choices />
      <div className="h-11 rounded-lg bg-ink/60 lg:h-10" />
    </div>
  );
}

/** `choices` has the height of a segmented control instead of an input's. */
function SkeletonField({ label, choices = false }: { label: string; choices?: boolean }) {
  return (
    <div className="text-sm font-medium text-ink">
      {label}
      <div className={`mt-1 h-12 rounded-lg bg-neutral-100 motion-safe:animate-pulse ${choices ? "" : "lg:h-11"}`} />
    </div>
  );
}

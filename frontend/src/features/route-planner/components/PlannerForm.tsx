"use client";

import { use, useId, useRef, useState, type FormEvent } from "react";
import { browser } from "react-dom";
import { SAMPLE_INTERVALS, type PlanRequest, type SampleInterval } from "../api/types";
import { nextHourLocalInput } from "../lib/format";
import { MAX_LOAD_LB, validateTrip, type TripErrors, type TripField } from "../lib/tripForm";
import { PlaceField } from "./PlaceField";

interface Props {
  pending: boolean;
  onSubmit: (req: PlanRequest) => void;
  /** Receive the place inputs, so the page can focus them from the trip summary and the "/" shortcut. */
  originRef?: (el: HTMLInputElement | null) => void;
  destinationRef?: (el: HTMLInputElement | null) => void;
}

/** "GMT+5" or "MST": the zone the departure field is read in. */
function viewerZoneName(): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZoneName: "short" }).formatToParts();
  return parts.find((part) => part.type === "timeZoneName")?.value ?? "";
}

// 16px text on small screens stops iOS Safari from zooming into a focused field.
const inputClass =
  "mt-1 block min-h-12 w-full rounded-lg border-2 border-transparent bg-neutral-100 px-3 text-base font-normal text-ink " +
  "placeholder:text-neutral-500 lg:min-h-11 lg:text-sm focus:border-ink focus:bg-white focus:outline-none aria-[invalid=true]:border-red-600";

export function PlannerForm({ pending, onSubmit, originRef, destinationRef }: Props) {
  // The default departure is "next hour in the viewer's time zone", which only the browser knows.
  use(browser("The default departure time uses the viewer's local clock."));

  const id = useId();
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [departure, setDeparture] = useState(() => nextHourLocalInput());
  const [load, setLoad] = useState("36000");
  const [interval, setSampleInterval] = useState<SampleInterval>(25);
  const [errors, setErrors] = useState<TripErrors>({});
  const fieldRefs = useRef<Partial<Record<TripField, HTMLInputElement | null>>>({});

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
      departure_time: new Date(departure).toISOString(),
      load_weight_lb: Math.round(Number(load)),
      sample_interval_miles: interval,
    });
  }

  /** Editing a field clears its error; the next submit validates again. */
  function edit(field: TripField, set: (value: string) => void, value: string) {
    set(value);
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  const fieldProps = (field: TripField) => ({
    id: `${id}-${field}`,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${id}-${field}-error` : field === "departure" ? `${id}-departure-zone` : undefined,
    className: inputClass,
  });
  const errorText = (field: TripField) =>
    errors[field] && (
      <p id={`${id}-${field}-error`} className="mt-1 text-sm font-normal text-red-700">{errors[field]}</p>
    );

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-xl font-bold tracking-tight text-ink">Plan a trip</h2>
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
      {/* The date-time field needs about 200px; the load field needs far less. */}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <label className="block text-sm font-medium text-ink">
          Departure
          <input {...fieldProps("departure")} type="datetime-local" value={departure} required
            onChange={(e) => edit("departure", setDeparture, e.target.value)}
            ref={(el) => { fieldRefs.current.departure = el; }} />
          {errorText("departure") || (
            <p id={`${id}-departure-zone`} className="mt-1 text-xs font-normal text-neutral-600">
              Your local time ({viewerZoneName()})
            </p>
          )}
        </label>
        <label className="block text-sm font-medium text-ink">
          Load weight (lb)
          <input {...fieldProps("load")} type="number" inputMode="numeric" min={1} max={MAX_LOAD_LB} step={500}
            value={load} required onChange={(e) => edit("load", setLoad, e.target.value)}
            ref={(el) => { fieldRefs.current.load = el; }} />
          {errorText("load")}
        </label>
      </div>
      <fieldset className="text-sm font-medium text-ink">
        <legend>Check the weather every</legend>
        <div className="mt-1 flex rounded-lg bg-neutral-100 p-1">
          {SAMPLE_INTERVALS.map((n) => (
            <label key={n} className={`flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-md text-sm
              has-focus-visible:ring-2 has-focus-visible:ring-blue-600
              ${interval === n ? "bg-white text-ink shadow-sm" : "text-neutral-600 hover:text-ink"}`}>
              <input type="radio" name={`${id}-interval`} value={n} checked={interval === n}
                onChange={() => setSampleInterval(n)} className="sr-only" />
              {n} miles
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" disabled={pending}
        className="min-h-12 w-full rounded-lg bg-ink px-4 text-base font-medium text-white hover:bg-neutral-700 focus-ring
          disabled:cursor-wait disabled:opacity-70">
        {pending ? "Planning routes…" : "Plan routes"}
      </button>
    </form>
  );
}

export function PlannerFormSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-14 rounded-lg bg-neutral-100 motion-safe:animate-pulse" />
      ))}
      <div className="h-12 rounded-lg bg-ink/60" />
    </div>
  );
}

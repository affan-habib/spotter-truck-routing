"use client";

import { use, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { browser } from "react-dom";
import { SAMPLE_INTERVALS, type PlanRequest, type SampleInterval } from "../api/types";
import { nextHourLocalInput } from "../lib/format";
import { MAX_LOAD_LB, validateTrip, type TripErrors, type TripField } from "../lib/tripForm";

interface Props {
  pending: boolean;
  onSubmit: (req: PlanRequest) => void;
  /** Receives the origin input so the page can focus it (the "/" shortcut). */
  originRef?: (el: HTMLInputElement | null) => void;
}

// 16px text on small screens stops iOS Safari from zooming into a focused field.
const inputClass =
  "mt-1 w-full rounded-md border bg-white px-3 py-2.5 text-base text-slate-900 sm:py-2 sm:text-sm " +
  "focus:outline-none focus:ring-2 focus:ring-sky-600/40 aria-[invalid=true]:border-red-600 " +
  "border-slate-300 focus:border-sky-600";

export function PlannerForm({ pending, onSubmit, originRef }: Props) {
  // The default departure is "next hour in the viewer's time zone", which only the browser knows.
  use(browser("The default departure time uses the viewer's local clock."));

  const id = useId();
  const [origin, setOrigin] = useState("Denver, CO");
  const [destination, setDestination] = useState("Chicago, IL");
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
  function edit(field: TripField, set: (value: string) => void) {
    return (e: ChangeEvent<HTMLInputElement>) => {
      set(e.target.value);
      if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    };
  }

  const fieldProps = (field: TripField) => ({
    id: `${id}-${field}`,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${id}-${field}-error` : undefined,
    className: inputClass,
  });
  const errorText = (field: TripField) =>
    errors[field] && (
      <p id={`${id}-${field}-error`} className="mt-1 text-xs font-normal text-red-700">{errors[field]}</p>
    );

  return (
    <form onSubmit={handleSubmit} className="space-y-3" noValidate aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="sr-only">Trip details</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-medium text-slate-700">
          Origin
          <input {...fieldProps("origin")} value={origin} autoComplete="off" required
            onChange={edit("origin", setOrigin)}
            ref={(el) => {
              fieldRefs.current.origin = el;
              originRef?.(el);
            }} />
          {errorText("origin")}
        </label>
        <label className="block text-xs font-medium text-slate-700">
          Destination
          <input {...fieldProps("destination")} value={destination} autoComplete="off" required
            onChange={edit("destination", setDestination)}
            ref={(el) => { fieldRefs.current.destination = el; }} />
          {errorText("destination")}
        </label>
      </div>
      {/* The date-time field needs about 200px; the load field needs far less. */}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <label className="block text-xs font-medium text-slate-700">
          Departure
          <input {...fieldProps("departure")} type="datetime-local" value={departure} required
            onChange={edit("departure", setDeparture)}
            ref={(el) => { fieldRefs.current.departure = el; }} />
          {errorText("departure")}
        </label>
        <label className="block text-xs font-medium text-slate-700">
          Load weight (lb)
          <input {...fieldProps("load")} type="number" inputMode="numeric" min={1} max={MAX_LOAD_LB} step={500}
            value={load} required onChange={edit("load", setLoad)}
            ref={(el) => { fieldRefs.current.load = el; }} />
          {errorText("load")}
        </label>
      </div>
      <fieldset className="text-xs font-medium text-slate-700">
        <legend>Check the weather every</legend>
        <div className="mt-1 flex rounded-md border border-slate-300 bg-white p-0.5">
          {SAMPLE_INTERVALS.map((n) => (
            <label key={n} className={`flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded text-sm
              has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sky-600
              ${interval === n ? "bg-sky-700 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              <input type="radio" name={`${id}-interval`} value={n} checked={interval === n}
                onChange={() => setSampleInterval(n)} className="sr-only" />
              {n} miles
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" disabled={pending}
        className="min-h-11 w-full rounded-md bg-sky-700 px-4 text-sm font-semibold text-white hover:bg-sky-800
          focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2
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
        <div key={i} className="h-14 rounded-md bg-slate-200/70 motion-safe:animate-pulse" />
      ))}
      <div className="h-11 rounded-md bg-sky-700/60" />
    </div>
  );
}

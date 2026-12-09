"use client";

import { use, useId, useState, type FormEvent } from "react";
import { browser } from "react-dom";
import { isDemoMode } from "../api/client";
import { DEMO_CITIES } from "../api/demoCities";
import { SAMPLE_INTERVALS, type PlanRequest, type SampleInterval } from "../api/types";
import { nextHourLocalInput } from "../lib/format";

const MAX_LOAD_LB = 80000;

interface Props {
  pending: boolean;
  onSubmit: (req: PlanRequest) => void;
}

const inputClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 " +
  "focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/30";

export function PlannerForm({ pending, onSubmit }: Props) {
  // The default departure is "next hour in the viewer's time zone", which only the browser knows.
  use(browser("The default departure time uses the viewer's local clock."));

  const id = useId();
  const [origin, setOrigin] = useState("Denver, CO");
  const [destination, setDestination] = useState("Chicago, IL");
  const [departure, setDeparture] = useState(() => nextHourLocalInput());
  const [load, setLoad] = useState("36000");
  const [interval, setSampleInterval] = useState<SampleInterval>(25);
  const [formError, setFormError] = useState<string | null>(null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const loadLb = Number(load);
    const departAt = new Date(departure);
    if (!origin.trim() || !destination.trim()) return setFormError("Enter an origin and a destination.");
    if (origin.trim().toLowerCase() === destination.trim().toLowerCase())
      return setFormError("Origin and destination must differ.");
    if (Number.isNaN(departAt.getTime())) return setFormError("Choose a departure date and time.");
    if (!Number.isFinite(loadLb) || loadLb <= 0 || loadLb > MAX_LOAD_LB)
      return setFormError(`Load weight must be between 1 and ${MAX_LOAD_LB.toLocaleString("en-US")} lb.`);
    setFormError(null);
    onSubmit({
      origin: origin.trim(),
      destination: destination.trim(),
      departure_time: departAt.toISOString(),
      load_weight_lb: Math.round(loadLb),
      sample_interval_miles: interval,
    });
  }

  const listId = isDemoMode ? `${id}-cities` : undefined;

  return (
    <form onSubmit={handleSubmit} className="space-y-3" noValidate>
      {isDemoMode && (
        <datalist id={listId}>
          {DEMO_CITIES.map((c) => (
            <option key={c.name} value={c.name} />
          ))}
        </datalist>
      )}
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs font-medium text-slate-600">
          Origin
          <input className={`${inputClass} mt-1`} list={listId} value={origin}
            onChange={(e) => setOrigin(e.target.value)} autoComplete="off" required />
        </label>
        <label className="block text-xs font-medium text-slate-600">
          Destination
          <input className={`${inputClass} mt-1`} list={listId} value={destination}
            onChange={(e) => setDestination(e.target.value)} autoComplete="off" required />
        </label>
      </div>
      <label className="block text-xs font-medium text-slate-600">
        Departure
        <input type="datetime-local" className={`${inputClass} mt-1`} value={departure}
          onChange={(e) => setDeparture(e.target.value)} required />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs font-medium text-slate-600">
          Load weight (lb)
          <input type="number" inputMode="numeric" min={1} max={MAX_LOAD_LB} step={500}
            className={`${inputClass} mt-1`} value={load} onChange={(e) => setLoad(e.target.value)} required />
        </label>
        <fieldset className="text-xs font-medium text-slate-600">
          <legend>Weather sample every</legend>
          <div className="mt-1 flex rounded-md border border-slate-300 bg-white p-0.5">
            {SAMPLE_INTERVALS.map((n) => (
              <label key={n} className={`flex-1 cursor-pointer rounded px-1 py-1.5 text-center text-sm
                has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-sky-600/40
                ${interval === n ? "bg-sky-700 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
                <input type="radio" name={`${id}-interval`} value={n} checked={interval === n}
                  onChange={() => setSampleInterval(n)} className="sr-only" />
                {n} mi
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      {formError && <p role="alert" className="text-sm text-red-700">{formError}</p>}
      <button type="submit" disabled={pending}
        className="w-full rounded-md bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800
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
        <div key={i} className="h-14 animate-pulse rounded-md bg-slate-200/70" />
      ))}
      <div className="h-10 rounded-md bg-sky-700/60" />
    </div>
  );
}

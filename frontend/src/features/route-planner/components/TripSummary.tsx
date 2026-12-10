"use client";

import type { Ref } from "react";
import type { PlanResponse } from "../api/types";
import { formatTripTime, type TripZone } from "../lib/tripTime";

interface Props {
  plan: PlanResponse;
  zone: TripZone;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  headingRef: Ref<HTMLHeadingElement>;
}

/** The planned trip in a few lines, with the places as the geocoder understood them. */
export function TripSummary({ plan, zone, editing, onEditingChange, headingRef }: Props) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <svg width="12" height="52" viewBox="0 0 12 52" aria-hidden className="shrink-0 text-ink">
          <circle cx="6" cy="8" r="4.5" fill="currentColor" />
          <path d="M6 15v20" stroke="#9ca3af" strokeWidth="2" />
          <rect x="1.5" y="39" width="9" height="9" fill="currentColor" />
        </svg>
        <h2 ref={headingRef} tabIndex={-1} className="min-w-0 flex-1 text-base font-semibold leading-7 tracking-tight text-ink outline-none">
          <span className="block truncate" title={plan.origin.name}>{plan.origin.name}</span>
          <span className="sr-only"> to </span>
          <span className="block truncate" title={plan.destination.name}>{plan.destination.name}</span>
        </h2>
        <button type="button" onClick={() => onEditingChange(!editing)} aria-expanded={editing} aria-controls="trip-form"
          className="min-h-11 shrink-0 rounded-full bg-neutral-100 px-4 text-sm font-medium text-ink hover:bg-neutral-200 focus-ring">
          {editing ? "Close" : "Edit"}
          <span className="sr-only"> trip</span>
        </button>
      </div>
      <ul aria-label="Trip details" className="mt-2 flex flex-wrap gap-1.5 text-sm text-ink *:rounded-full *:bg-neutral-100 *:px-2.5 *:py-1">
        <li>Leave {formatTripTime(plan.departure_time, zone.id)}</li>
        <li>{plan.load_weight_lb.toLocaleString("en-US")} lb</li>
        <li><span className="sr-only">Weather checked </span>Every {plan.sample_interval_miles} mi</li>
      </ul>
    </div>
  );
}

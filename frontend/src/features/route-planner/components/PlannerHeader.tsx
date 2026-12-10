import { SITE_NAME } from "@/lib/site";
import type { TripZone } from "../lib/tripTime";

interface Props {
  /** The zone of the times on the page, once there is a plan. */
  zone: TripZone | null;
  onShowShortcuts: () => void;
}

export function PlannerHeader({ zone, onShowShortcuts }: Props) {
  return (
    <header className="flex min-h-14 items-center justify-between gap-3 bg-ink px-4 text-white sm:px-5">
      <div className="flex min-w-0 items-center gap-2.5">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
          strokeLinejoin="round" aria-hidden className="shrink-0">
          <path d="M1 6h14v10H1zM15 9h4l4 4v3h-8" />
          <circle cx="6" cy="17.5" r="2" fill="#0b0f17" />
          <circle cx="18" cy="17.5" r="2" fill="#0b0f17" />
        </svg>
        <h1 className="truncate text-lg font-bold tracking-tight">{SITE_NAME}</h1>
      </div>
      <div className="flex shrink-0 items-center gap-4">
        {zone && (
          <p className="hidden text-sm text-neutral-300 md:block">
            Times in {zone.label} ({zone.isOrigin ? "origin" : "your time zone"})
          </p>
        )}
        <button type="button" onClick={onShowShortcuts} aria-keyshortcuts="?"
          className="hidden min-h-9 items-center gap-2 rounded-full bg-neutral-800 px-3.5 text-sm font-medium hover:bg-neutral-700 focus-ring lg:inline-flex">
          Keyboard shortcuts
          <kbd className="rounded bg-neutral-700 px-1.5 font-mono text-xs">?</kbd>
        </button>
      </div>
    </header>
  );
}

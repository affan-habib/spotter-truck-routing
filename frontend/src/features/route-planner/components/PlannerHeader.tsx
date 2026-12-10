import { SITE_NAME } from "@/lib/site";

export function PlannerHeader({ onShowShortcuts }: { onShowShortcuts: () => void }) {
  return (
    <header className="flex min-h-12 items-center justify-between gap-3 border-b border-neutral-200 bg-white pl-4 pr-1.5 sm:pl-5 sm:pr-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
          strokeLinejoin="round" aria-hidden className="shrink-0 text-accent">
          <path d="M1 6h14v10H1zM15 9h4l4 4v3h-8" />
          <circle cx="6" cy="17.5" r="2" fill="#fff" />
          <circle cx="18" cy="17.5" r="2" fill="#fff" />
        </svg>
        <h1 className="truncate text-base font-semibold tracking-tight">{SITE_NAME}</h1>
      </div>
      <button type="button" onClick={onShowShortcuts} aria-label="Keyboard shortcuts" aria-keyshortcuts="?"
        className="group relative grid size-11 shrink-0 place-items-center rounded-full text-neutral-600 hover:bg-neutral-100 hover:text-ink focus-ring lg:size-9">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
          strokeLinejoin="round" aria-hidden>
          <rect x="2" y="5" width="20" height="14" rx="2.5" />
          <path d="M6 9.5h.01M10 9.5h.01M14 9.5h.01M18 9.5h.01M6 14.5h.01M18 14.5h.01M9.5 14.5h5" />
        </svg>
        <span aria-hidden className="pointer-events-none invisible absolute right-0 top-full z-[1100] mt-1.5 whitespace-nowrap rounded-md bg-ink px-2.5 py-1.5
          text-xs font-medium text-white shadow-md group-hover:visible group-focus-visible:visible">
          Keyboard shortcuts
        </span>
      </button>
    </header>
  );
}

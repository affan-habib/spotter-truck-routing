import type { ReactNode } from "react";

const ICON = {
  origin: <circle cx="12" cy="12" r="5.5" strokeWidth="3" />,
  destination: <path d="M12 21.5c4.5-4.6 7-8.2 7-11.5a7 7 0 0 0-14 0c0 3.3 2.5 6.9 7 11.5zM12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z" />,
  departure: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2" />,
  load: <path d="M6.5 9h11l3 11.5h-17zM12 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />,
};

/** Puts an icon inside the start of a field. The field leaves room for it with its own padding. */
export function FieldIcon({ icon, children }: { icon: keyof typeof ICON; children: ReactNode }) {
  return (
    <div className="relative mt-1">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
        strokeLinejoin="round" aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 my-auto text-neutral-600">
        {ICON[icon]}
      </svg>
      {children}
    </div>
  );
}

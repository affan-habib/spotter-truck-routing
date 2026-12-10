"use client";

import { useEffect, useId, useRef } from "react";
import { SHORTCUTS } from "../lib/shortcuts";

interface Props {
  open: boolean;
  onClose: () => void;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
}

/**
 * Native modal <dialog>: the browser traps focus, closes on Escape and returns focus to the
 * control that opened it.
 */
export function ShortcutsDialog({ open, onClose, enabled, onEnabledChange }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      // A click on the backdrop lands on the <dialog> itself.
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl p-0 text-ink shadow-2xl backdrop:bg-neutral-900/40"
    >
      <div className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-xl font-bold tracking-tight">Keyboard shortcuts</h2>
          <form method="dialog">
            <button className="min-h-9 rounded-full px-3 text-sm font-medium text-neutral-600 hover:bg-neutral-100 focus-ring"
              aria-label="Close keyboard shortcuts">
              Close
            </button>
          </form>
        </div>
        <p className="text-sm text-neutral-600">
          Shortcuts work anywhere except while you are typing in a field.
        </p>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={enabled} onChange={(e) => onEnabledChange(e.target.checked)}
            className="h-4 w-4 accent-accent" />
          Enable single-key shortcuts
        </label>
        <dl className={`divide-y divide-neutral-100 text-sm ${enabled ? "" : "opacity-50"}`}>
          {SHORTCUTS.map((s) => (
            <div key={s.description} className="flex items-center justify-between gap-4 py-2">
              <dt className="text-neutral-700">{s.description}</dt>
              <dd className="flex shrink-0 gap-1">
                {s.keys.map((k) => (
                  <kbd key={k} className="min-w-6 rounded border border-neutral-300 bg-neutral-50 px-1.5 py-0.5 text-center font-mono text-xs">
                    {k}
                  </kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </dialog>
  );
}

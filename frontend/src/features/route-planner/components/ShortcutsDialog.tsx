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
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/40"
    >
      <div className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-base font-semibold">Keyboard shortcuts</h2>
          <form method="dialog">
            <button className="rounded-md px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-700"
              aria-label="Close keyboard shortcuts">
              Close
            </button>
          </form>
        </div>
        <p className="text-sm text-slate-600">
          Shortcuts work anywhere except while you are typing in a field.
        </p>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={enabled} onChange={(e) => onEnabledChange(e.target.checked)}
            className="h-4 w-4 accent-sky-700" />
          Enable single-key shortcuts
        </label>
        <dl className={`divide-y divide-slate-100 text-sm ${enabled ? "" : "opacity-50"}`}>
          {SHORTCUTS.map((s) => (
            <div key={s.description} className="flex items-center justify-between gap-4 py-2">
              <dt className="text-slate-700">{s.description}</dt>
              <dd className="flex shrink-0 gap-1">
                {s.keys.map((k) => (
                  <kbd key={k} className="min-w-6 rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-center font-mono text-xs">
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

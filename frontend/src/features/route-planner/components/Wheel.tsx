import { useEffect, useId, useRef } from "react";
import { prefersReducedMotion } from "../lib/motion";

interface Props<T extends string | number> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/** The height of one row, in pixels. Five rows show, and the middle one is the chosen one. */
export const WHEEL_ROW = 40;
/** Scrolling has stopped once this long passes without a scroll event. */
const SETTLE_MS = 100;

/**
 * A column that scrolls until the wanted value is in the middle, like the pickers on phones. A
 * click and the arrow keys work too: for assistive technology it is a listbox.
 */
export function Wheel<T extends string | number>({ label, options, value, onChange, className = "" }: Props<T>) {
  const id = useId();
  const ref = useRef<HTMLDivElement | null>(null);
  const placed = useRef(false);
  const timer = useRef(0);
  const index = Math.max(0, options.findIndex((option) => option.value === value));

  const scrollTo = (row: number, smooth: boolean) =>
    ref.current?.scrollTo({ top: row * WHEEL_ROW, behavior: smooth && !prefersReducedMotion() ? "smooth" : "instant" });

  useEffect(() => {
    scrollTo(index, placed.current);
    placed.current = true;
  }, [index]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function settle() {
    const row = Math.round((ref.current?.scrollTop ?? 0) / WHEEL_ROW);
    const option = options[Math.min(options.length - 1, Math.max(0, row))];
    if (option.value === value) return;
    onChange(option.value);
    // Go back if the change was refused, as for a time that has passed. If it was accepted, the
    // wheel is already where it should be and the next render keeps it there.
    timer.current = window.setTimeout(() => {
      const chosen = ref.current?.querySelector<HTMLElement>("[aria-selected=true]");
      if (chosen) scrollTo(Number(chosen.dataset.row), true);
    }, 50);
  }

  return (
    <div ref={ref} role="listbox" aria-label={label} tabIndex={0} aria-activedescendant={`${id}-${index}`}
      onScroll={() => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(settle, SETTLE_MS);
      }}
      onKeyDown={(e) => {
        const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: options.length - 1 }[e.key];
        if (next === undefined) return;
        e.preventDefault();
        if (options[next]) onChange(options[next].value);
      }}
      style={{ height: 5 * WHEEL_ROW, paddingBlock: 2 * WHEEL_ROW }}
      className={`relative snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-lg [scrollbar-width:none] focus-ring ${className}`}>
      {options.map((option, row) => (
        <div key={option.value} id={`${id}-${row}`} role="option" aria-selected={row === index} data-row={row}
          onClick={() => onChange(option.value)} style={{ height: WHEEL_ROW }}
          className={`flex cursor-pointer snap-center items-center justify-center whitespace-nowrap text-base tabular-nums
            ${row === index ? "font-medium text-ink" : "text-neutral-600"}`}>
          {option.label}
        </div>
      ))}
    </div>
  );
}

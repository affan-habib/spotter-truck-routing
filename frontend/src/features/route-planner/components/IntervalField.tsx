import { useId } from "react";
import { SAMPLE_INTERVALS, type SampleInterval } from "../api/types";

interface Props {
  value: SampleInterval;
  onChange: (value: SampleInterval) => void;
}

/** How far apart the checkpoints are, on one line. They are radio buttons, so the arrow keys move between them. */
export function IntervalField({ value, onChange }: Props) {
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={id} className="flex min-h-9 items-center justify-between gap-3 text-sm">
      <span id={id} className="whitespace-nowrap text-neutral-600">Weather every</span>
      <div className="flex items-center gap-1">
        {SAMPLE_INTERVALS.map((miles) => (
          <label key={miles} className="flex h-9 min-w-10 cursor-pointer items-center justify-center rounded-full px-2.5 tabular-nums text-neutral-600
            hover:bg-neutral-100 has-checked:bg-accent has-checked:font-medium has-checked:text-white has-focus-visible:ring-2
            has-focus-visible:ring-blue-600 has-focus-visible:ring-offset-2 lg:h-7 lg:min-w-9 lg:px-2">
            <input type="radio" name={`${id}-interval`} value={miles} checked={value === miles} onChange={() => onChange(miles)}
              className="sr-only" aria-label={`${miles} miles`} />
            {miles}
          </label>
        ))}
        <span aria-hidden className="ml-1 text-neutral-600">mi</span>
      </div>
    </div>
  );
}

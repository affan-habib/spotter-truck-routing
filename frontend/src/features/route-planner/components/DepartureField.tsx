import { useState, type ReactNode, type Ref, type SelectHTMLAttributes } from "react";
import { dayOptions, moveToDay, nextHour, startOfDay, timeOptions, type DepartureOption } from "../lib/departure";
import { SegmentedControl } from "./SegmentedControl";

interface Props {
  /** Epoch milliseconds, or null to leave at the moment the trip is planned. */
  value: number | null;
  onChange: (value: number | null) => void;
  /** The id, styling and error attributes shared by every field of the form. */
  fieldProps: SelectHTMLAttributes<HTMLSelectElement> & { id: string };
  error: ReactNode;
  /** Receives the time select, which takes focus when the departure is not valid. */
  timeRef: Ref<HTMLSelectElement>;
}

const MODES = [
  { value: "now", label: "Leave now" },
  { value: "later", label: "Schedule" },
] as const;

/** Leave now, or on a chosen day and time. Native selects open the phone's own picker. */
export function DepartureField({ value, onChange, fieldProps, error, timeRef }: Props) {
  // Read again when a list is about to open, so a page left open does not offer times that passed.
  const [now, setNow] = useState(() => Date.now());
  const refresh = () => setNow(Date.now());

  return (
    <div>
      <SegmentedControl legend="Departure" name={`${fieldProps.id}-mode`} options={MODES} value={value === null ? "now" : "later"}
        onChange={(mode) => {
          refresh();
          onChange(mode === "now" ? null : nextHour(Date.now()));
        }} />
      {value !== null && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <select aria-label="Departure day" className={fieldProps.className} value={startOfDay(value)} onFocus={refresh}
            onChange={(e) => onChange(moveToDay(value, Number(e.target.value), Date.now()))}>
            <Options options={dayOptions(now, value)} />
          </select>
          <select {...fieldProps} aria-label="Departure time" value={value} onFocus={refresh} ref={timeRef}
            onChange={(e) => onChange(Number(e.target.value))}>
            <Options options={timeOptions(now, value)} />
          </select>
        </div>
      )}
      {error}
    </div>
  );
}

function Options({ options }: { options: DepartureOption[] }) {
  return options.map(({ ms, label }) => <option key={ms} value={ms}>{label}</option>);
}

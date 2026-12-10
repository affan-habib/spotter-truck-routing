import { useState } from "react";
import { dayOptions, initialDeparture, MINUTES, startOfDay, withClock } from "../lib/departure";
import { Wheel, WHEEL_ROW } from "./Wheel";

interface Props {
  value: number | null;
  /** Only times after this moment can be chosen. */
  now: number;
  /** Takes the chosen time, or null to leave now. */
  onChoose: (value: number | null) => void;
}

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((hour, value) => ({ value, label: String(hour) }));
const QUARTERS = MINUTES.map((value) => ({ value, label: String(value).padStart(2, "0") }));
const HALVES = [{ value: 0, label: "AM" }, { value: 12, label: "PM" }];

/** Scroll to a day and a time and set it, or leave now. Nothing changes until a button is pressed. */
export function DeparturePicker({ value, now, onChoose }: Props) {
  const [chosen, setChosen] = useState(() => initialDeparture(value, now));
  const day = startOfDay(chosen);
  const clock = new Date(chosen);
  const hours = clock.getHours();
  const half = hours < 12 ? 0 : 12;
  const minutes = clock.getMinutes();
  const set = (nextDay: number, nextHours: number, nextMinutes: number) => setChosen(withClock(nextDay, nextHours, nextMinutes, now));

  return (
    <div className="p-4 text-sm font-medium">
      <div className="relative grid grid-cols-[1.8fr_1fr_1fr_1fr]">
        {/* The band that marks the chosen row. */}
        <div aria-hidden className="absolute inset-x-0 rounded-lg bg-neutral-100" style={{ top: 2 * WHEEL_ROW, height: WHEEL_ROW }} />
        <Wheel label="Day" options={dayOptions(now).map(({ ms, label }) => ({ value: ms, label }))} value={day}
          onChange={(next) => set(next, hours, minutes)} />
        <Wheel label="Hour" options={HOURS} value={hours % 12} onChange={(next) => set(day, half + next, minutes)} />
        <Wheel label="Minute" options={QUARTERS} value={minutes} onChange={(next) => set(day, hours, next)} />
        <Wheel label="AM or PM" options={HALVES} value={half} onChange={(next) => set(day, next + (hours % 12), minutes)} />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => onChoose(null)}
          className="min-h-11 rounded-lg bg-neutral-100 hover:bg-neutral-200 focus-ring lg:min-h-10">
          Leave now
        </button>
        <button type="button" onClick={() => onChoose(chosen)}
          className="min-h-11 rounded-lg bg-accent text-white hover:bg-accent-dark focus-ring lg:min-h-10">
          Set time
        </button>
      </div>
    </div>
  );
}

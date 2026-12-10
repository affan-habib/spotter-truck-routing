/**
 * The choices for a scheduled departure: a day, then a time in quarter hours. Both are epoch
 * milliseconds in the viewer's time zone, so a change to or from summer time needs no special case.
 */

const STEP_MINUTES = 15;
/** Today and the next six days. The API accepts departures up to seven days ahead. */
const DAYS = 7;

export interface DepartureOption {
  ms: number;
  label: string;
}

const dayFormat = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/** The start of the next whole hour, offered first when scheduling. */
export function nextHour(now: number): number {
  const d = new Date(now);
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return d.getTime();
}

export function startOfDay(ms: number): number {
  return new Date(ms).setHours(0, 0, 0, 0);
}

/** The days a trip can leave on. `chosen` is always included, even once it has passed. */
export function dayOptions(now: number, chosen: number): DepartureOption[] {
  const days = [startOfDay(chosen)];
  for (let i = 0; i < DAYS; i++) {
    const d = new Date(startOfDay(now));
    d.setDate(d.getDate() + i);
    if (quarterHours(d.getTime(), now).length > 0) days.push(d.getTime());
  }
  const tomorrow = new Date(startOfDay(now));
  tomorrow.setDate(tomorrow.getDate() + 1);
  return unique(days).map((ms) => ({
    ms,
    label: ms === startOfDay(now) ? "Today" : ms === tomorrow.getTime() ? "Tomorrow" : dayFormat.format(ms),
  }));
}

/** The times still to come on the day of `chosen`, which is always included. */
export function timeOptions(now: number, chosen: number): DepartureOption[] {
  return unique([chosen, ...quarterHours(startOfDay(chosen), now)]).map((ms) => ({ ms, label: timeFormat.format(ms) }));
}

/** The same clock time on another day, or that day's first time when it has already passed. */
export function moveToDay(chosen: number, day: number, now: number): number {
  const clock = new Date(chosen);
  const moved = new Date(day).setHours(clock.getHours(), clock.getMinutes(), 0, 0);
  return moved > now ? moved : (quarterHours(day, now)[0] ?? moved);
}

function quarterHours(day: number, now: number): number[] {
  const times: number[] = [];
  for (let minute = 0; minute < 24 * 60; minute += STEP_MINUTES) {
    const ms = new Date(day).setHours(0, minute, 0, 0);
    if (ms > now) times.push(ms);
  }
  return times;
}

const unique = (times: number[]) => [...new Set(times)].sort((a, b) => a - b);

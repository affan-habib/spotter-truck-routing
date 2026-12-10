/**
 * The choices for a scheduled departure: a day, then a time in quarter hours. Times are epoch
 * milliseconds, and days and clock times are in the viewer's time zone.
 */

export const MINUTES = [0, 15, 30, 45];
/** Today and the next six days. The API accepts departures up to seven days ahead. */
const DAYS = 7;

const dayFormat = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/** The start of the next whole hour, offered first when scheduling. */
export function nextHour(now: number): number {
  const d = new Date(now);
  return d.setHours(d.getHours() + 1, 0, 0, 0);
}

/** The time a picker starts at: the one set before while it is still to come, or else the next whole hour. */
export function initialDeparture(value: number | null, now: number): number {
  return value !== null && value > now ? value : nextHour(now);
}

export function startOfDay(ms: number): number {
  return new Date(ms).setHours(0, 0, 0, 0);
}

/** The start of each day a trip can leave on, beginning with the day of the next quarter hour. */
export function dayOptions(now: number): { ms: number; label: string }[] {
  const today = startOfDay(now);
  const first = startOfDay(nextQuarter(now)) === today ? 0 : 1;
  return Array.from({ length: DAYS - first }, (_, i) => addDays(today, first + i)).map((ms) => ({ ms, label: dayLabel(ms, now) }));
}

/** A clock time on a day, or the next quarter hour when that has already passed. */
export function withClock(day: number, hours: number, minutes: number, now: number): number {
  return Math.max(new Date(day).setHours(hours, minutes, 0, 0), nextQuarter(now));
}

/** "Today, 4:06 PM", "Sat, Dec 12, 6:15 AM". */
export function formatDeparture(ms: number, now: number): string {
  return `${dayLabel(startOfDay(ms), now)}, ${timeFormat.format(ms)}`;
}

function dayLabel(day: number, now: number): string {
  const today = startOfDay(now);
  return day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : dayFormat.format(day);
}

function nextQuarter(now: number): number {
  const d = new Date(now);
  return d.setMinutes((Math.floor(d.getMinutes() / 15) + 1) * 15, 0, 0);
}

function addDays(day: number, count: number): number {
  const d = new Date(day);
  return d.setDate(d.getDate() + count);
}

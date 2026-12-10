/** "17 h 37 m", or "54 min" below an hour, where a lone "m" could be read as miles. */
export function formatDuration(minutes: number): string {
  const total = Math.round(minutes); // first, so 119.7 minutes is 2 h 00 m and not 1 h 60 m
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h} h ${m.toString().padStart(2, "0")} m` : `${m} min`;
}

export function formatMiles(miles: number): string {
  return `${Math.round(miles).toLocaleString("en-US")} mi`;
}

/** "1 mi", "195 mi", or one decimal below a mile so a short stretch never reads as 0. */
export function formatStretch(miles: number): string {
  return miles < 1 ? `${miles.toFixed(1)} mi` : formatMiles(miles);
}

/** Value for <input type="datetime-local"> at the next whole hour, in local time. */
export function nextHourLocalInput(now = new Date()): string {
  const d = new Date(now);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

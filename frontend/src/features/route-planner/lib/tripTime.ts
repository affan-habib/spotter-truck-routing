/**
 * Times in the trip's own time zone (ADR-0011). Every time in the results uses the origin's
 * zone, so a driver and a dispatcher elsewhere read the same clock.
 */
export interface TripZone {
  /** IANA name, such as "America/Denver". */
  id: string;
  /** Name for people, such as "Mountain Time". */
  label: string;
  /** False when the origin's zone is not known and the viewer's is used instead. */
  isOrigin: boolean;
}

export function viewerTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The origin's zone, or the viewer's when the API has none or this browser does not know it. */
export function tripZone(timeZone: string | null | undefined): TripZone {
  if (timeZone) {
    try {
      return { id: timeZone, label: zoneLabel(timeZone), isOrigin: true };
    } catch {
      // an unknown zone name: fall through to the viewer's zone
    }
  }
  const viewer = viewerTimeZone();
  return { id: viewer, label: zoneLabel(viewer), isOrigin: false };
}

/** "Mountain Time", "Pakistan Standard Time"; throws a RangeError for an unknown zone. */
export function zoneLabel(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longGeneric" }).formatToParts();
  return parts.find((part) => part.type === "timeZoneName")?.value ?? timeZone;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** "Thu 3:40 PM" in the given zone. Takes an ISO time or epoch milliseconds. */
export function formatTripTime(time: string | number, timeZone: string): string {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "numeric", minute: "2-digit" });
    formatters.set(timeZone, formatter);
  }
  return formatter.format(new Date(time));
}

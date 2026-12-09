/** The heaviest load the API accepts, in pounds. */
export const MAX_LOAD_LB = 80_000;

const HOUR_MS = 3_600_000;
/** The API accepts departures from an hour ago up to seven days ahead. */
const EARLIEST_DEPARTURE_MS = HOUR_MS;
const LATEST_DEPARTURE_MS = 7 * 24 * HOUR_MS;

export type TripField = "origin" | "destination" | "departure" | "load";
export type TripErrors = Partial<Record<TripField, string>>;

/** The form's values as typed; `departure` is a datetime-local value in the viewer's time zone. */
export interface TripFields {
  origin: string;
  destination: string;
  departure: string;
  load: string;
}

/**
 * Checks a trip before it is sent, with the API's limits, so each mistake is shown on its own
 * field. This also catches a tab left open for hours, whose departure time is now in the past.
 */
export function validateTrip(fields: TripFields, now = Date.now()): TripErrors {
  const errors: TripErrors = {};

  const origin = fields.origin.trim();
  const destination = fields.destination.trim();
  if (!origin) errors.origin = "Enter where the trip starts.";
  if (!destination) errors.destination = "Enter where the trip ends.";
  else if (origin.toLowerCase() === destination.toLowerCase())
    errors.destination = "Choose a destination different from the origin.";

  const departure = new Date(fields.departure).getTime();
  if (Number.isNaN(departure)) errors.departure = "Choose a departure date and time.";
  else if (departure < now - EARLIEST_DEPARTURE_MS)
    errors.departure = "Choose a departure time no more than an hour in the past.";
  else if (departure > now + LATEST_DEPARTURE_MS)
    errors.departure = "Choose a departure time within the next 7 days.";

  // The form sends whole pounds, so check the value that will be sent.
  const load = Math.round(Number(fields.load));
  if (!Number.isFinite(load) || load < 1 || load > MAX_LOAD_LB)
    errors.load = `Enter a load between 1 and ${MAX_LOAD_LB.toLocaleString("en-US")} lb.`;

  return errors;
}

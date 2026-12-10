/**
 * A local stand-in for TomTom, Open-Meteo and the map tiles, used by the end-to-end tests.
 *
 * The Django API is pointed here through TOMTOM_BASE_URL and OPEN_METEO_BASE_URL. Answers are
 * computed from each request, so they stay valid whatever the date:
 * - place suggestions are the names in that file that start with the typed text;
 * - reverse geocoding names the nearest of those places within 50 miles, and is in Bangladesh otherwise;
 * - geocoding looks the query up in ../fixtures/places.json, ignoring a trailing ZIP code;
 * - routing returns a direct route plus alternatives that curve north and south, at 55 mph;
 * - visits (PostHog) and error reports (Sentry) from the browser are accepted and dropped;
 * - the forecast is calm except for a snowstorm between Denver and Chicago that lasts for the
 *   next 30 hours: 1.2 in/hr of snow, which is High risk.
 *
 * Tests can make requests fail: POST /__stub/fail with {"match", "times", "status"} fails the
 * next `times` requests whose decoded URL contains `match`.
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const PORT = Number(process.env.STUB_PORT ?? 8190);
const API_KEY = process.env.STUB_TOMTOM_KEY ?? "e2e-stub-key";
const PLACES = JSON.parse(readFileSync(new URL("../fixtures/places.json", import.meta.url), "utf8"));

const MPH = 55;
const METERS_PER_MILE = 1609.344;
const MILES_PER_POINT = 5;
/** Sideways offset of each alternative at its middle, as a share of the trip's length. */
const ALTERNATIVE_BULGES = [0.18, -0.25];
const STORM = { lat: 40.8, lng: -96.3, radiusMiles: 100, hours: 30 };
// A 1x1 transparent PNG, so the map loads no real tiles.
const BLANK_TILE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

/** Armed failures: { match, times, status }. */
let failures = [];

function milesBetween([lat1, lng1], [lat2, lng2]) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(a));
}

/** Points from `from` to `to`, pushed sideways at the middle by `bulge` times the length. */
function curve(from, to, bulge) {
  const k = Math.cos((((from[0] + to[0]) / 2) * Math.PI) / 180); // shrinks longitude to distance
  const dx = (to[1] - from[1]) * k;
  const dy = to[0] - from[0];
  const length = Math.hypot(dx, dy);
  const [nx, ny] = [-dy / length, dx / length]; // left of the direction of travel
  const steps = Math.max(10, Math.round(milesBetween(from, to) / MILES_PER_POINT));
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const offset = bulge * length * Math.sin(Math.PI * f);
    points.push([from[0] + dy * f + ny * offset, from[1] + (dx * f + nx * offset) / k]);
  }
  return points;
}

/** A TomTom route: legs that do not repeat their shared point, with elapsed times as progress. */
function tomTomRoute(legPoints) {
  const legs = [];
  const progress = [];
  let previous = null;
  let index = 0;
  let meters = 0;
  let seconds = 0;
  for (const points of legPoints) {
    const legStart = { meters, seconds };
    for (const point of points) {
      if (previous) {
        const step = milesBetween(previous, point) * METERS_PER_MILE;
        meters += step;
        seconds += step / ((MPH * METERS_PER_MILE) / 3600);
      }
      if (index % 10 === 0) progress.push({ pointIndex: index, distanceInMeters: Math.round(meters), travelTimeInSeconds: Math.round(seconds) });
      previous = point;
      index += 1;
    }
    legs.push({
      summary: { lengthInMeters: Math.round(meters - legStart.meters), travelTimeInSeconds: Math.round(seconds - legStart.seconds) },
      points: points.map(([latitude, longitude]) => ({ latitude, longitude })),
    });
  }
  if (progress.at(-1).pointIndex !== index - 1) {
    progress.push({ pointIndex: index - 1, distanceInMeters: Math.round(meters), travelTimeInSeconds: Math.round(seconds) });
  }
  return {
    summary: { lengthInMeters: Math.round(meters), travelTimeInSeconds: Math.round(seconds), trafficDelayInSeconds: 0 },
    legs,
    progress,
  };
}

function geocode(query) {
  const place = PLACES[query.trim().replace(/\s+\d{5}$/, "").toLowerCase()];
  return {
    summary: { query, numResults: place ? 1 : 0 },
    results: place
      ? [{ type: "Geography", position: { lat: place.lat, lon: place.lon }, address: { freeformAddress: place.name } }]
      : [],
  };
}

function reverseGeocode(position) {
  const point = position.split(",").map(Number);
  const place = Object.values(PLACES).find(({ lat, lon }) => milesBetween(point, [lat, lon]) < 50);
  return { addresses: [{ address: place ? { countryCode: "US", freeformAddress: place.name } : { countryCode: "BD", freeformAddress: "Dhaka" } }] };
}

function suggest(text) {
  const names = Object.values(PLACES).map((place) => place.name);
  return {
    results: names
      .filter((name) => name.toLowerCase().startsWith(text.toLowerCase()))
      .map((name) => ({ type: "Geography", entityType: "Municipality", address: { freeformAddress: name } })),
  };
}

function calculateRoute(locations, maxAlternatives) {
  const stops = locations.split(":").map((pair) => pair.split(",").map(Number));
  if (stops.length > 2) {
    // A via route: one leg per pair of stops; the second leg starts after the shared point.
    const legs = stops.slice(1).map((stop, i) => curve(stops[i], stop, 0));
    return { routes: [tomTomRoute(legs.map((points, i) => (i === 0 ? points : points.slice(1))))] };
  }
  const [from, to] = stops;
  const bulges = [0, ...ALTERNATIVE_BULGES.slice(0, maxAlternatives)];
  return { routes: bulges.map((bulge) => tomTomRoute([curve(from, to, bulge)])) };
}

function forecast(params) {
  // The API asks for the origin's time zone with timezone=auto and no hourly variables.
  if (params.get("timezone") === "auto") return { timezone: "America/Denver", utc_offset_seconds: -25200 };
  const lats = params.get("latitude").split(",").map(Number);
  const lngs = params.get("longitude").split(",").map(Number);
  const start = Date.parse(`${params.get("start_date")}T00:00:00Z`) / 1000;
  const end = Date.parse(`${params.get("end_date")}T23:00:00Z`) / 1000;
  const stormEnds = Date.now() / 1000 + STORM.hours * 3600;
  const items = lats.map((lat, i) => {
    const inStorm = milesBetween([lat, lngs[i]], [STORM.lat, STORM.lng]) <= STORM.radiusMiles;
    const hourly = { time: [], wind_speed_10m: [], wind_direction_10m: [], rain: [], showers: [], snowfall: [], temperature_2m: [], weather_code: [] };
    for (let t = start; t <= end; t += 3600) {
      const snowing = inStorm && t <= stormEnds;
      hourly.time.push(t);
      hourly.wind_speed_10m.push(snowing ? 28 : 8);
      hourly.wind_direction_10m.push(snowing ? 315 : 250);
      hourly.rain.push(0);
      hourly.showers.push(0);
      hourly.snowfall.push(snowing ? 1.2 : 0);
      hourly.temperature_2m.push(snowing ? 24 : 38);
      hourly.weather_code.push(snowing ? 75 : 2);
    }
    return { latitude: lat, longitude: lngs[i], utc_offset_seconds: 0, timezone: "GMT", hourly };
  });
  return items.length === 1 ? items[0] : items;
}

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

async function readJson(req) {
  let text = "";
  for await (const chunk of req) text += chunk;
  return text ? JSON.parse(text) : {};
}

const server = createServer((req, res) => {
  handle(req, res).catch((error) => send(res, 500, { error: String(error) }));
});

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = decodeURIComponent(url.pathname);

  if (path === "/__stub/health") return send(res, 200, { status: "ok" });
  if (path === "/__stub/fail" && req.method === "POST") {
    const { match, times = 1, status = 500 } = await readJson(req);
    failures.push({ match, times, status });
    return send(res, 200, { armed: failures.length });
  }
  if (path === "/__stub/reset" && req.method === "POST") {
    failures = [];
    return send(res, 200, { armed: 0 });
  }
  if (path.startsWith("/posthog/") || path === "/api/1/envelope/") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    return send(res, 200, {});
  }
  if (path.startsWith("/tiles/")) return send(res, 200, BLANK_TILE, "image/png");

  const target = decodeURIComponent(req.url);
  const failure = failures.find((f) => f.times > 0 && target.includes(f.match));
  if (failure) {
    failure.times -= 1;
    return send(res, failure.status, { detailedError: { code: "STUB_FAILURE", message: "Armed by a test" } });
  }

  const tomTom = path.startsWith("/search/2/") || path.startsWith("/routing/1/calculateRoute/");
  if (tomTom && url.searchParams.get("key") !== API_KEY) {
    return send(res, 403, { detailedError: { code: "FORBIDDEN", message: "Unknown key" } });
  }
  let match;
  if ((match = path.match(/^\/search\/2\/geocode\/(.+)\.json$/))) return send(res, 200, geocode(match[1]));
  if ((match = path.match(/^\/search\/2\/reverseGeocode\/(.+)\.json$/))) return send(res, 200, reverseGeocode(match[1]));
  if ((match = path.match(/^\/search\/2\/search\/(.+)\.json$/))) return send(res, 200, suggest(match[1]));
  if ((match = path.match(/^\/routing\/1\/calculateRoute\/([^/]+)\/json$/))) {
    return send(res, 200, calculateRoute(match[1], Number(url.searchParams.get("maxAlternatives") ?? 0)));
  }
  if (path === "/v1/forecast") return send(res, 200, forecast(url.searchParams));
  return send(res, 404, { error: `The stub does not serve ${path}` });
}

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Provider stub listening on http://127.0.0.1:${PORT}`);
});

import type { Weather } from "../api/types";

/**
 * The small weather picture at the truck: what to draw for a forecast, and the drawing itself.
 * It is drawn from a `SceneMotion`, so a paused scene can be drawn again exactly as it was.
 */

export interface Scene {
  /** 0 (none) to 1 (as heavy as the No Travel limits). */
  snow: number;
  rain: number;
  windMph: number;
  /** Which way the wind carries things across the picture: 1 to the right (east), -1 to the left. */
  windSign: 1 | -1;
  clouds: "none" | "some" | "full";
  fog: boolean;
  night: boolean;
}

/** How far everything has moved, in pixels. Grows while the trip is playing. */
export interface SceneMotion {
  wind: number;
  fall: number;
  road: number;
}

/** The rates at which No Travel starts (ADR-0006), used as the heaviest picture. */
const HEAVIEST_SNOW = 3;
const HEAVIEST_RAIN = 1;
/** Even a trace shows up. */
const LIGHTEST = 0.15;
const PARTICLES = 140;
const ROAD_HEIGHT = 20;

export function sceneFor(weather: Weather, night: boolean): Scene {
  const { summary } = weather;
  const snowy = /snow/i.test(summary);
  const rainy = !snowy && /rain|drizzle|shower|thunder/i.test(summary);
  // Below Low risk amounts differ a hundredfold; the square root keeps light weather visible.
  const intensity = (amount: number, heaviest: number, named: boolean) =>
    amount > 0 || named ? Math.min(1, Math.max(LIGHTEST, Math.sqrt(amount / heaviest))) : 0;
  return {
    snow: intensity(weather.snow_in_hr, HEAVIEST_SNOW, snowy),
    rain: intensity(weather.rain_in_hr, HEAVIEST_RAIN, rainy),
    windMph: weather.wind_mph,
    windSign: blowsEast(weather.wind_from_degrees) ? 1 : -1,
    clouds: summary === "Clear" ? "none" : /^(mostly clear|partly cloudy)$/i.test(summary) ? "some" : "full",
    fog: /fog/i.test(summary),
    night,
  };
}

/** A direction is where the wind comes from, so wind from the west (270°) blows east. */
function blowsEast(fromDegrees: number | null | undefined): boolean {
  return fromDegrees == null || Math.sin((fromDegrees * Math.PI) / 180) <= 0;
}

const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];

/** "northwest" for 315. */
export function compassName(degrees: number): string {
  return COMPASS[Math.round(degrees / 45) % 8];
}

/** Whether the sun is below the horizon, to within a few minutes. */
export function isNight(ms: number, lat: number, lng: number): boolean {
  const rad = Math.PI / 180;
  const days = ms / 86_400_000;
  const yearAngle = (2 * Math.PI * (days + 10)) / 365.25; // from the winter solstice; 1970 began 10 days after it
  const declination = -23.44 * rad * Math.cos(yearAngle);
  const hourAngle = ((days % 1) * 360 - 180 + lng) * rad;
  return Math.sin(lat * rad) * Math.sin(declination) + Math.cos(lat * rad) * Math.cos(declination) * Math.cos(hourAngle) < 0;
}

/** Moves the scene on by `seconds`. */
export function advance(motion: SceneMotion, scene: Scene, seconds: number, driving: boolean): void {
  motion.wind += scene.windSign * scene.windMph * 3.5 * seconds;
  motion.fall += (scene.snow > 0 ? 45 : 260) * seconds;
  if (driving) motion.road += 90 * seconds;
}

const wrap = (value: number, size: number) => ((value % size) + size) % size;
/** Fixed pseudo-random numbers from 0 to 1, so every drawing puts things in the same places. */
const scatter = (i: number, salt: number) => wrap(Math.sin(i * 127.1 + salt * 311.7) * 43758.5453, 1);

export function drawScene(
  ctx: CanvasRenderingContext2D, width: number, height: number, scene: Scene, motion: SceneMotion, facing: "east" | "west",
): void {
  const ground = height - ROAD_HEIGHT;
  const wet = scene.snow > 0 || scene.rain > 0;
  const dark = scene.night || wet;

  const sky = ctx.createLinearGradient(0, 0, 0, ground);
  const [top, bottom] = scene.night ? ["#0f1b33", "#334566"]
    : wet ? ["#64748b", "#94a3b8"]
      : scene.clouds === "full" ? ["#b6c2d1", "#dde4ec"] : ["#93cdfa", "#dff1ff"];
  sky.addColorStop(0, top);
  sky.addColorStop(1, bottom);
  ctx.globalAlpha = 1;
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  if (scene.clouds !== "full") {
    ctx.fillStyle = scene.night ? "#e2e8f0" : "#fbbf24";
    circle(ctx, width - 44, 34, 15);
  }
  if (scene.clouds !== "none") {
    ctx.fillStyle = dark ? "#cbd5e1" : "#ffffff";
    ctx.globalAlpha = dark ? 0.35 : 0.85;
    const count = scene.clouds === "some" ? 2 : Math.ceil(width / 70);
    for (let i = 0; i < count; i++) {
      const x = wrap(scatter(i, 1) * 40 + (i * (width + 80)) / count + motion.wind * 0.12, width + 80) - 40;
      const y = 18 + scatter(i, 2) * 18;
      // One shape, so the parts do not show through each other.
      ctx.beginPath();
      for (const [dx, dy, radius] of [[-16, 4, 10], [0, 0, 14], [17, 4, 11]]) {
        ctx.moveTo(x + dx + radius, y + dy);
        ctx.arc(x + dx, y + dy, radius, 0, 2 * Math.PI);
      }
      ctx.fill();
    }
  }

  // Wind: more, longer and faster lines in stronger wind.
  ctx.strokeStyle = dark ? "#ffffff" : "#475569";
  ctx.lineCap = "round";
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 0.5;
  const streaks = Math.round(scene.windMph / 6);
  const length = 14 + scene.windMph * 1.2;
  ctx.beginPath();
  for (let i = 0; i < streaks; i++) {
    const x = wrap(scatter(i, 3) * width + motion.wind * (0.8 + scatter(i, 4) * 0.5), width + length) - length;
    const y = 14 + ((i + 0.5) / streaks) * (ground - 24);
    ctx.moveTo(x, y);
    ctx.lineTo(x + length, y);
  }
  ctx.stroke();

  // Rain and snow lean with the wind.
  const lean = scene.windSign * Math.min(1.2, scene.windMph / 40);
  if (scene.rain > 0) {
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = "#dbeafe";
    ctx.beginPath();
    for (let i = 0; i < PARTICLES * scene.rain; i++) {
      const { x, y } = particle(i, 5);
      ctx.moveTo(x, y);
      ctx.lineTo(x + lean * 9, y + 9);
    }
    ctx.stroke();
  }
  if (scene.snow > 0) {
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < PARTICLES * scene.snow; i++) {
      const { x, y } = particle(i, 8);
      circle(ctx, x, y, 1.1 + scatter(i, 9) * 1.5);
    }
  }
  if (scene.fog) {
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = "#e5e7eb";
    ctx.fillRect(0, 0, width, ground);
  }

  ctx.globalAlpha = 1;
  ctx.fillStyle = scene.snow > 0 ? "#f8fafc" : scene.night ? "#1f2937" : "#64748b";
  ctx.fillRect(0, ground - 3, width, 4);
  ctx.fillStyle = "#374151";
  ctx.fillRect(0, ground, width, ROAD_HEIGHT);
  ctx.fillStyle = "#d1d5db";
  const gap = 34;
  const shift = wrap(facing === "east" ? -motion.road : motion.road, gap);
  for (let x = shift - gap; x < width; x += gap) ctx.fillRect(x, ground + 12, 16, 2);
  drawTruck(ctx, width / 2, ground + 6, facing);

  function particle(i: number, salt: number) {
    const depth = 0.7 + scatter(i, salt) * 0.6;
    // Multiples of these two numbers spread points evenly over a plane, without clumps.
    return {
      x: wrap(i * 0.7548777 * width + motion.wind * depth, width),
      y: wrap(i * 0.5698403 * ground + motion.fall * depth, ground),
    };
  }
}

function drawTruck(ctx: CanvasRenderingContext2D, x: number, road: number, facing: "east" | "west") {
  ctx.save();
  ctx.translate(x, road);
  if (facing === "west") ctx.scale(-1, 1);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-48, -38, 64, 32);
  ctx.fillStyle = "#2563eb";
  ctx.beginPath();
  ctx.moveTo(19, -6);
  ctx.lineTo(19, -32);
  ctx.lineTo(32, -32);
  ctx.lineTo(42, -19);
  ctx.lineTo(42, -6);
  ctx.fill();
  ctx.fillStyle = "#dbeafe";
  ctx.beginPath();
  ctx.moveTo(26, -19);
  ctx.lineTo(26, -28);
  ctx.lineTo(31, -28);
  ctx.lineTo(37, -19);
  ctx.fill();
  ctx.fillStyle = "#0b0f17";
  ctx.fillRect(-48, -7, 90, 3);
  for (const wheel of [-36, -22, 29]) circle(ctx, wheel, -4, 6);
  ctx.fillStyle = "#9ca3af";
  for (const wheel of [-36, -22, 29]) circle(ctx, wheel, -4, 2);
  ctx.restore();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

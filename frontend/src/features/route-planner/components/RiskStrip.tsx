import { RISK_COLOR } from "../lib/risk";
import type { RouteTrack } from "../lib/playback";

/**
 * The route's risk in driving order, start to destination. Decorative: the text beside it says
 * the same in words. `by` picks the scale: miles on a route card, hours on the timeline.
 */
export function RiskStrip({ track, by, className }: { track: RouteTrack; by: "miles" | "hours"; className?: string }) {
  return (
    <span aria-hidden className={`flex overflow-hidden ${className ?? ""}`}>
      {track.stretches.map((stretch) => (
        <span key={stretch.startMile}
          style={{
            flexGrow: by === "miles" ? stretch.endMile - stretch.startMile : stretch.endHour - stretch.startHour,
            background: RISK_COLOR[stretch.level],
          }}
          className="basis-0" />
      ))}
    </span>
  );
}

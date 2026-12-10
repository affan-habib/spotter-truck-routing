import { RISK_COLOR } from "../lib/risk";
import type { RouteTrack } from "../lib/playback";

/**
 * The route's risk in driving order, start to destination. Decorative: the text beside it says
 * the same in words. Each stretch is as long as the hours it takes.
 */
export function RiskStrip({ track, className }: { track: RouteTrack; className?: string }) {
  return (
    <span aria-hidden className={`flex overflow-hidden ${className ?? ""}`}>
      {track.stretches.map((stretch) => (
        <span key={stretch.startMile}
          style={{
            flexGrow: stretch.endHour - stretch.startHour,
            background: RISK_COLOR[stretch.level],
          }}
          className="basis-0" />
      ))}
    </span>
  );
}

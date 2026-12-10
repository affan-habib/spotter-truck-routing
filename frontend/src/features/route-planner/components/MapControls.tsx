import { focusMap } from "../lib/mapPanel";
import { RiskLegend } from "./RiskLegend";

interface Props {
  showHeatmap: boolean;
  onShowHeatmapChange: (show: boolean) => void;
  /** Whether the map shows all the routes; the button for that appears only when it does not. */
  routesInView: boolean;
  onShowAllRoutes: () => void;
}

/** What lies over the map: the heatmap switch, the way back to the routes, and the legend. */
export function MapControls({ showHeatmap, onShowHeatmapChange, routesInView, onShowAllRoutes }: Props) {
  return (
    <>
      <div className="absolute left-3 top-3 z-[1000] flex flex-wrap gap-2">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-white px-4 text-sm font-medium text-ink shadow-md
          hover:bg-neutral-100 has-focus-visible:ring-2 has-focus-visible:ring-blue-600">
          <input type="checkbox" checked={showHeatmap} onChange={(e) => onShowHeatmapChange(e.target.checked)}
            aria-keyshortcuts="H" className="size-4 accent-accent outline-none" />
          Weather heatmap
        </label>
        {!routesInView && (
          <button type="button" aria-keyshortcuts="F"
            onClick={() => {
              onShowAllRoutes();
              // The button goes away once the routes are in view, so move focus off it.
              focusMap();
            }}
            className="min-h-11 rounded-full bg-white px-4 text-sm font-medium text-ink shadow-md hover:bg-neutral-100 focus-ring">
            Show all routes
          </button>
        )}
      </div>
      <RiskLegend className="pointer-events-none absolute right-3 top-3 z-[1000] space-y-1 rounded-xl bg-white/95 px-3 py-2.5 shadow-md max-sm:hidden" />
    </>
  );
}

import { RISK_LEVELS } from "../api/types";
import { RISK_COLOR, RISK_LABEL } from "../lib/risk";

export function RiskLegend() {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 rounded-lg bg-white/95 px-3 py-2 text-[11px] text-slate-700 shadow ring-1 ring-slate-900/10"
      aria-label="Risk level colours">
      {RISK_LEVELS.map((l) => (
        <li key={l} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: RISK_COLOR[l] }} aria-hidden />
          {RISK_LABEL[l]}
        </li>
      ))}
    </ul>
  );
}

import type { RiskLevel } from "../api/types";
import { RISK_COLOR, RISK_LABEL } from "../lib/risk";

/** Colour dot plus text, so the level never depends on colour alone. */
export function RiskBadge({ level, prefix }: { level: RiskLevel; prefix?: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: RISK_COLOR[level] }} aria-hidden />
      {prefix ? `${prefix}: ` : ""}
      {RISK_LABEL[level]}
    </span>
  );
}

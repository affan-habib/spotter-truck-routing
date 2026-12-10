import { RISK_LEVELS } from "../api/types";
import { RISK_COLOR, RISK_LABEL } from "../lib/risk";

export function RiskLegend({ className }: { className: string }) {
  return (
    <ul aria-label="Risk level colours" className={`text-xs font-medium text-ink ${className}`}>
      {RISK_LEVELS.map((level) => (
        <li key={level} className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="size-2.5 rounded-[3px]" style={{ background: RISK_COLOR[level] }} aria-hidden />
          {RISK_LABEL[level]}
        </li>
      ))}
    </ul>
  );
}

import type { RiskLevel } from "../api/types";

export const RISK_SCORE: Record<RiskLevel, number> = {
  low: 0,
  moderate: 1,
  high: 2,
  severe: 3,
  no_travel: 4,
};

export const RISK_LABEL: Record<RiskLevel, string> = {
  low: "Low",
  moderate: "Moderate",
  high: "High",
  severe: "Severe",
  no_travel: "No Travel",
};

/** Ramp green → purple. Levels are always shown with a text label too, never colour alone. */
export const RISK_COLOR: Record<RiskLevel, string> = {
  low: "#16a34a",
  moderate: "#eab308",
  high: "#f97316",
  severe: "#dc2626",
  no_travel: "#7e22ce",
};

export function worseOf(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_SCORE[a] >= RISK_SCORE[b] ? a : b;
}

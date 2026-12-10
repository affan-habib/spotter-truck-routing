import { RISK_LEVELS, type RiskLevel, type RiskLevelIndex } from "../api/types";

/** Numeric score per level; also the value used in heatmap grids and average risk. */
export const RISK_SCORE: Record<RiskLevel, RiskLevelIndex> = {
  low: 0,
  moderate: 1,
  high: 2,
  severe: 3,
  no_travel: 4,
};

export const RISK_LEVEL_BY_INDEX: Record<RiskLevelIndex, RiskLevel> = {
  0: RISK_LEVELS[0],
  1: RISK_LEVELS[1],
  2: RISK_LEVELS[2],
  3: RISK_LEVELS[3],
  4: RISK_LEVELS[4],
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

/** A pale background and a dark text colour per level, for panels that carry text (7:1 or better). */
export const RISK_TINT: Record<RiskLevel, { background: string; text: string }> = {
  low: { background: "#dcfce7", text: "#14532d" },
  moderate: { background: "#fef9c3", text: "#713f12" },
  high: { background: "#ffedd5", text: "#7c2d12" },
  severe: { background: "#fee2e2", text: "#7f1d1d" },
  no_travel: { background: "#f3e8ff", text: "#581c87" },
};

export function worseOf(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_SCORE[a] >= RISK_SCORE[b] ? a : b;
}

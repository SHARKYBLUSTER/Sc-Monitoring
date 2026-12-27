import type { VitalLevel } from "../types";

export function vitalLevel(ratio: number | null | undefined): VitalLevel {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "unknown";

  const percentage = Math.round(ratio * 100);
  if (percentage >= 91) return "green";
  if (percentage >= 50) return "blue";
  if (percentage >= 30) return "orange";
  return "red";
}

import { clamp01, formatRatio, formatReading } from "../services/format";
import type { FieldReading } from "../types";

export function RatioBar({ label, reading }: { label: string; reading?: FieldReading }) {
  const ratio = reading?.ratio ?? null;
  const normalized = ratio === null ? 0 : clamp01(ratio);
  return (
    <div className="ratio-row">
      <div className="ratio-heading">
        <span>{label}</span>
        <strong>{formatReading(reading)}</strong>
      </div>
      <div
        className="ratio-track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={ratio === null ? undefined : Math.round(normalized * 100)}
        aria-valuetext={ratio === null ? "N/D" : formatRatio(ratio)}
      >
        <span style={{ width: `${normalized * 100}%` }} />
      </div>
    </div>
  );
}

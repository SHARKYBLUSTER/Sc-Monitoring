import { clamp01, formatRatio, formatReading } from "../services/format";
import type { FieldReading, GaugeColor } from "../types";

interface GaugeProps {
  label: string;
  reading?: FieldReading;
  size?: number;
  color?: GaugeColor;
  compact?: boolean;
}

export function Gauge({ label, reading, size = 128, color, compact = false }: GaugeProps) {
  const rawRatio = reading?.ratio;
  const ratio = rawRatio === null || rawRatio === undefined || !Number.isFinite(rawRatio)
    ? null
    : rawRatio;
  const normalized = ratio === null ? 0 : clamp01(ratio);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const derivedLevel: GaugeColor = reading?.level === "critical"
    ? "critical"
    : reading?.level === "danger" || reading?.level === "warning"
      ? "warning"
      : ratio !== null && ratio <= 0.1
        ? "critical"
        : ratio !== null && ratio <= 0.25
          ? "warning"
          : "nominal";
  const level = color ?? derivedLevel;
  const value = compact ? formatRatio(ratio) : formatReading(reading);
  const accessibleValue = !compact && ratio !== null
    ? `${value}, ratio ${formatRatio(ratio)}`
    : value;

  return (
    <div className={`gauge gauge-${level}${compact ? " gauge-compact" : ""}`}>
      <div
        className="gauge-dial"
        style={{ width: size, height: size }}
        role="img"
        aria-label={`${label} : ${accessibleValue}`}
      >
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle className="gauge-track" cx="60" cy="60" r={radius} />
          <circle
            className="gauge-value"
            cx="60"
            cy="60"
            r={radius}
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - normalized)}
          />
        </svg>
        <div className="gauge-center">
          <strong>{value}</strong>
          {!compact && ratio !== null ? <span>{formatRatio(ratio)}</span> : null}
        </div>
      </div>
      <span className="gauge-label">{label}</span>
    </div>
  );
}

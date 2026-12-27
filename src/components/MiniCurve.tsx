import { formatNumber, formatRatio } from "../services/format";
import { SERIES_WINDOW_MS, type SeriesPoint } from "../state/series";

interface MiniCurveProps {
  label: string;
  points: SeriesPoint[];
  kind: "ratio" | "value";
  unit?: string;
}

const WIDTH = 320;
const HEIGHT = 76;
const PADDING = 6;

export function MiniCurve({ label, points, kind, unit = "" }: MiniCurveProps) {
  const latest = points.at(-1);
  const end = latest?.t ?? 0;
  const start = end - SERIES_WINDOW_MS;
  const values = points.map((point) => point.value);
  const rawMin = kind === "ratio" || values.length === 0 ? 0 : Math.min(...values);
  const rawMax = kind === "ratio" || values.length === 0 ? 1 : Math.max(...values);
  const margin = rawMax - rawMin < 0.0001 ? 1 : (rawMax - rawMin) * 0.12;
  const min = kind === "ratio" ? 0 : rawMin - margin;
  const max = kind === "ratio" ? 1 : rawMax + margin;
  const span = max - min || 1;
  const coordinates = points.map((point) => ({
    x: PADDING + ((point.t - start) / SERIES_WINDOW_MS) * (WIDTH - 2 * PADDING),
    y: PADDING + (1 - (point.value - min) / span) * (HEIGHT - 2 * PADDING),
  }));
  const path = coordinates.map((point, index) =>
    `${index === 0 ? "M" : "L"}${point.x.toFixed(2)},${point.y.toFixed(2)}`,
  ).join(" ");
  const displayValue = !latest
    ? "N/D"
    : kind === "ratio"
      ? formatRatio(latest.value)
      : `${formatNumber(latest.value, 2)} ${unit}`.trim();

  return (
    <figure className="mini-curve">
      <figcaption>
        <span>{label}</span>
        <strong>{displayValue}</strong>
      </figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`${label}, historique volatile de 30 secondes maximum : ${displayValue}`}
      >
        <line className="curve-grid" x1={PADDING} y1={HEIGHT / 2} x2={WIDTH - PADDING} y2={HEIGHT / 2} />
        {path ? <path className="curve-line" d={path} /> : null}
      </svg>
      {!latest ? <span className="curve-empty">En attente d’une nouvelle frame fraîche</span> : null}
      <span className="curve-caption">30 s max · 180 points max · mémoire seulement</span>
    </figure>
  );
}

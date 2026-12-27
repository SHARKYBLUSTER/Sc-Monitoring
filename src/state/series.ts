import type { FieldReading } from "../types";

export const SERIES_WINDOW_MS = 30_000;
export const SERIES_MAX_POINTS = 180;

export interface SeriesPoint {
  t: number;
  value: number;
}

export type SeriesKind = "ratio" | "value";

export interface SeriesDefinition {
  id: string;
  label: string;
  kind: SeriesKind;
  unit?: string;
}

export const TRACKED_SERIES: SeriesDefinition[] = [
  { id: "health", label: "Santé", kind: "ratio" },
  { id: "oxygen", label: "Oxygène", kind: "ratio" },
  { id: "hull", label: "Coque", kind: "ratio" },
  { id: "shields", label: "Boucliers", kind: "ratio" },
  { id: "h2_fuel", label: "Carburant H2", kind: "ratio" },
  { id: "qt_fuel", label: "Carburant quantique", kind: "ratio" },
  { id: "speed", label: "Vitesse", kind: "value", unit: "m/s" },
  { id: "alt", label: "Altitude", kind: "value", unit: "m" },
  { id: "g_current", label: "Accélération", kind: "value", unit: "g" },
];

export function readingPointValue(
  reading: FieldReading | undefined,
  kind: SeriesKind,
): number | null {
  const value = kind === "ratio" ? reading?.ratio : reading?.value;
  return value === null || value === undefined || !Number.isFinite(value) ? null : value;
}

export function appendPoint(
  points: SeriesPoint[],
  point: SeriesPoint,
  now = point.t,
): SeriesPoint[] {
  if (!Number.isFinite(point.value) || !Number.isFinite(point.t)) return points;
  return [...points, point]
    .filter((candidate) => now - candidate.t <= SERIES_WINDOW_MS)
    .slice(-SERIES_MAX_POINTS);
}

export function sequenceRegressed(
  previous: number | null,
  next: number | null,
): boolean {
  return previous !== null && next !== null && next < previous;
}

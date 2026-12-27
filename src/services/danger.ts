import type { FieldReading } from "../types";

export type DangerLevel = "green" | "blue" | "yellow" | "orange" | "red" | "unknown";
export type ActorFieldLevel = DangerLevel | "neutral";

export type ActorFieldId =
  | "heart_rate"
  | "body_temp"
  | "intoxication"
  | "ambient_radiation"
  | "ext_temp"
  | "breathable"
  | "pressure"
  | "gravity"
  | "atmo_density"
  | "location"
  | "location_system"
  | "jurisdiction"
  | "armistice_zone"
  | "crime_stat";

interface RangeThresholds {
  normalMin: number;
  normalMax: number;
  low: { blue: number; yellow: number; orange: number };
  high: { blue: number; yellow: number; orange: number };
}

export const ACTOR_DANGER_THRESHOLDS = {
  bodyTemp: {
    normalMin: 36.5,
    normalMax: 37.5,
    low: { blue: 36, yellow: 35.5, orange: 34.5 },
    high: { blue: 38, yellow: 38.5, orange: 39.5 },
  },
  heartRate: {
    normalMin: 60,
    normalMax: 100,
    low: { blue: 50, yellow: 40, orange: 30 },
    high: { blue: 110, yellow: 120, orange: 150 },
  },
  extTemp: {
    normalMin: -20,
    normalMax: 40,
    low: { blue: -30, yellow: -40, orange: -60 },
    high: { blue: 50, yellow: 60, orange: 80 },
  },
  pressure: {
    normalMin: 950,
    normalMax: 1050,
    low: { blue: 800, yellow: 600, orange: 400 },
    high: { blue: 1100, yellow: 1200, orange: 1400 },
  },
  gravity: {
    normalMin: 0.8,
    normalMax: 1.2,
    low: { blue: 0.5, yellow: 0.2, orange: 0 },
    high: { blue: 1.5, yellow: 2, orange: 4 },
  },
  atmoDensity: {
    normalMin: 0.8,
    normalMax: 1.4,
    low: { blue: 0.5, yellow: 0.2, orange: 0.05 },
    high: { blue: 1.8, yellow: 2.5, orange: 3.5 },
  },
  radiation: { blue: 0.3, orange: 0.7, red: 1.5 },
} as const satisfies Record<string, RangeThresholds | { blue: number; orange: number; red: number }>;

export const DANGER_LEVEL_LABELS: Record<ActorFieldLevel, string> = {
  green: "Normal",
  blue: "Vigilance faible",
  yellow: "Vigilance",
  orange: "Danger",
  red: "Danger critique",
  unknown: "Donnée indisponible",
  neutral: "Information",
};

const MISSING_VALUES = new Set([
  "", "N/D", "ND", "N_A", "N_D", "---", "—", "UNSPECIFIED", "UNKNOWN", "NULL", "NONE",
]);
const SAFE_ATMOSPHERE_VALUES = new Set(["SAFE", "BREATHABLE", "AIR_OK", "OUI", "YES", "TRUE", "ON"]);
const ARMISTICE_VALUES = new Set(["ARMISTICE", "OUI", "YES", "TRUE", "ON"]);
const OPEN_ZONE_VALUES = new Set(["OPEN", "NON", "NO", "FALSE", "OFF"]);

function normalize(value: string | null | undefined): string {
  const raw = (value ?? "").trim().toUpperCase();
  if (MISSING_VALUES.has(raw)) return "N/D";
  const normalized = raw.replace(/[\s\/-]+/g, "_");
  return MISSING_VALUES.has(normalized) || /^_+$/.test(normalized) ? "N/D" : normalized;
}

function readingText(reading: FieldReading): string {
  return normalize(reading.text || reading.bare);
}

function isMissing(value: string): boolean {
  return MISSING_VALUES.has(value);
}

function isNegative(value: number | null | undefined): boolean {
  return typeof value === "number" && Number.isFinite(value) && value < 0;
}

function rangeLevel(value: number | null | undefined, thresholds: RangeThresholds): DangerLevel {
  if (typeof value !== "number" || !Number.isFinite(value)) return "unknown";
  const { normalMin, normalMax, low, high } = thresholds;
  if (value >= normalMin && value <= normalMax) return "green";

  if (value < normalMin) {
    if (value >= low.blue) return "blue";
    if (value >= low.yellow) return "yellow";
    if (value >= low.orange) return "orange";
    return "red";
  }

  if (value <= high.blue) return "blue";
  if (value <= high.yellow) return "yellow";
  if (value <= high.orange) return "orange";
  return "red";
}

function radiationLevel(value: number | null | undefined): DangerLevel {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "unknown";
  const thresholds = ACTOR_DANGER_THRESHOLDS.radiation;
  if (value < thresholds.blue) return "green";
  if (value < thresholds.orange) return "blue";
  if (value < thresholds.red) return "orange";
  return "red";
}

function intoxicationLevel(value: number | null | undefined): DangerLevel {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return "unknown";
  if (value === 0) return "green";
  if (value === 1) return "blue";
  if (value === 2) return "orange";
  return "red";
}

function crimeStatLevel(value: number | null | undefined): DangerLevel {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return "unknown";
  if (value === 0) return "green";
  if (value === 1) return "blue";
  if (value === 2) return "yellow";
  if (value === 3) return "orange";
  return "red";
}

function breathableLevel(reading: FieldReading): DangerLevel {
  if (reading.on === true) return "green";
  if (reading.on === false) return "red";
  const text = readingText(reading);
  if (isMissing(text)) return "unknown";
  return SAFE_ATMOSPHERE_VALUES.has(text) ? "green" : "red";
}

function armisticeLevel(reading: FieldReading): DangerLevel {
  if (reading.on === true) return "green";
  if (reading.on === false) return "red";
  const text = readingText(reading);
  if (ARMISTICE_VALUES.has(text)) return "green";
  if (OPEN_ZONE_VALUES.has(text)) return "red";
  return "unknown";
}

function jurisdictionLevel(reading: FieldReading): DangerLevel {
  const text = readingText(reading);
  if (isMissing(text)) return "unknown";
  return text.replaceAll("_", "") === "UNGOVERNED" ? "red" : "green";
}

export function informationLevel(value: string | null | undefined): ActorFieldLevel {
  return isMissing(normalize(value)) ? "unknown" : "neutral";
}

export function actorFieldLevel(
  fieldId: ActorFieldId,
  reading: FieldReading | undefined,
): ActorFieldLevel {
  if (!reading) return "unknown";

  switch (fieldId) {
    case "heart_rate":
      return isNegative(reading.value) ? "unknown" : rangeLevel(reading.value, ACTOR_DANGER_THRESHOLDS.heartRate);
    case "body_temp":
      return isNegative(reading.value) ? "unknown" : rangeLevel(reading.value, ACTOR_DANGER_THRESHOLDS.bodyTemp);
    case "intoxication":
      return intoxicationLevel(reading.value);
    case "ambient_radiation":
      return radiationLevel(reading.value);
    case "ext_temp":
      return rangeLevel(reading.value, ACTOR_DANGER_THRESHOLDS.extTemp);
    case "breathable":
      return breathableLevel(reading);
    case "pressure":
      return isNegative(reading.value) ? "unknown" : rangeLevel(reading.value, ACTOR_DANGER_THRESHOLDS.pressure);
    case "gravity":
      return isNegative(reading.value) ? "unknown" : rangeLevel(reading.value, ACTOR_DANGER_THRESHOLDS.gravity);
    case "atmo_density":
      return isNegative(reading.value) ? "unknown" : rangeLevel(reading.value, ACTOR_DANGER_THRESHOLDS.atmoDensity);
    case "location":
    case "location_system":
      return informationLevel(reading.text || reading.bare);
    case "jurisdiction":
      return jurisdictionLevel(reading);
    case "armistice_zone":
      return armisticeLevel(reading);
    case "crime_stat":
      return crimeStatLevel(reading.value);
    default:
      return "unknown";
  }
}

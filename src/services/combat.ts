import type { FieldReading } from "../types";

export type AnnunciatorLevel = "blue" | "yellow" | "red" | "unknown";
export type SpooledLevel = "green" | "yellow" | "unknown";
export type CombatRatioLevel = "nominal" | "warning" | "critical" | "unknown";
export type IntegrityRatioLevel = "blue" | "yellow" | "orange" | "red" | "unknown";
export type VehicleFlightLevel = "green" | "yellow" | "gray" | "unknown";

const MINOR_ANNUNCIATORS = new Set(["MINOR_ON", "MINOR_FLASHING"]);
const MAJOR_ANNUNCIATORS = new Set(["MAJOR_ON", "MAJOR_FLASHING"]);
const NORMAL_ANNUNCIATORS = new Set(["NOMINAL", "OFF"]);

function readingText(reading: FieldReading | undefined): string {
  return (reading?.text || reading?.bare || "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_")
    .replace(/^ANNUNCIATOR_STATE_/, "");
}

export function annunciatorLevel(reading: FieldReading | undefined): AnnunciatorLevel {
  if (!reading) return "unknown";
  const text = readingText(reading);
  if (MINOR_ANNUNCIATORS.has(text)) return "yellow";
  if (MAJOR_ANNUNCIATORS.has(text)) return "red";
  if (NORMAL_ANNUNCIATORS.has(text)) return "blue";
  if (!text && reading.on === true) return "red";
  if (!text && reading.on === false) return "blue";
  return "unknown";
}

export function annunciatorFlashing(reading: FieldReading | undefined): boolean {
  const text = readingText(reading);
  return text === "MINOR_FLASHING" || text === "MAJOR_FLASHING";
}

export function spooledLevel(reading: FieldReading | undefined): SpooledLevel {
  if (!reading) return "unknown";
  const text = readingText(reading);
  if (text === "READY" || (!text && reading.on === true)) return "green";
  if (text === "SPOOLING" || (!text && reading.on === false)) return "yellow";
  return "unknown";
}

export type FlightAidLevel = "green" | "red" | "unknown";

export function flightSwitchLevel(reading: FieldReading | undefined): FlightAidLevel {
  if (!reading) return "unknown";
  const text = readingText(reading);
  if (text === "ON" || text === "OUI") return "green";
  if (text === "OFF" || text === "NON") return "red";
  if (!text && reading.on === true) return "green";
  if (!text && reading.on === false) return "red";
  return "unknown";
}

function doorReadingText(reading: FieldReading): string {
  return readingText(reading)
    .replace(/^DOOR_OPEN_STATE_/, "")
    .replace(/^DOOR_LOCK_STATE_/, "");
}

export function doorOpenLevel(reading: FieldReading | undefined): FlightAidLevel {
  if (!reading) return "unknown";
  const text = doorReadingText(reading);
  if (text === "CLOSED") return "green";
  if (text === "OPENED") return "red";
  return "unknown";
}

export function doorLockLevel(reading: FieldReading | undefined): FlightAidLevel {
  if (!reading) return "unknown";
  const text = doorReadingText(reading);
  if (text === "LOCKED") return "green";
  if (text === "UNLOCKED") return "red";
  return "unknown";
}

export function combatRatioLevel(reading: FieldReading | undefined): CombatRatioLevel {
  if (reading?.level === "critical") return "critical";
  if (reading?.level === "danger" || reading?.level === "warning") return "warning";
  const ratio = reading?.ratio;
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "unknown";
  if (ratio <= 0.1) return "critical";
  if (ratio <= 0.25) return "warning";
  return "nominal";
}

export function integrityRatioLevel(reading: FieldReading | undefined): IntegrityRatioLevel {
  const ratio = reading?.ratio;
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "unknown";
  if (ratio > 0.9) return "blue";
  if (ratio >= 0.5) return "yellow";
  if (ratio >= 0.3) return "orange";
  return "red";
}

export function vehicleFlightLevel(reading: FieldReading | undefined): VehicleFlightLevel {
  if (!reading) return "unknown";
  const text = readingText(reading).replace(/^VEHICLE_COMPONENT_DEPLOYMENT_STATE_/, "");
  if (reading.kind === "bool") {
    if (reading.on === true) return "yellow";
    if (reading.on === false) return "green";
    if (text === "LND" || text === "ON") return "yellow";
    if (text === "AIR" || text === "OFF") return "green";
    return "unknown";
  }
  if (text === "DEPLOYED") return "green";
  if (text === "DEPLOYING" || text === "RETRACTING") return "yellow";
  if (text === "RETRACTED") return "gray";
  return "unknown";
}

export function boostRatioLevel(
  reserves: FieldReading | undefined,
  critical: FieldReading | undefined,
): IntegrityRatioLevel {
  if (critical?.on === true) return "red";
  return integrityRatioLevel(reserves);
}

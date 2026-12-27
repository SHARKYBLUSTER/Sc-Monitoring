import type {
  AlertLevel,
  ConnectionStatus,
  Context,
  FieldReading,
  Freshness,
} from "../types";

export const contextLabels: Record<Context, string> = {
  FRONT_END: "Front-end",
  LOADING: "Chargement",
  ON_FOOT: "À pied",
  EVA: "EVA",
  QUANTUM: "Navigation quantique",
  PILOT: "Pilotage",
  COMBAT: "Combat",
  TURRET: "Tourelle",
  GUNNER: "Gunner",
  CREW: "Équipage",
  UNKNOWN: "Inconnu",
};

export const connectionLabels: Record<ConnectionStatus, string> = {
  OFFLINE: "Hors ligne",
  CONNECTING: "Connexion",
  CONNECTED: "Connecté",
  AUTH_REQUIRED: "Passphrase requise",
  ERROR: "Erreur",
};

export const freshnessLabels: Record<Freshness, string> = {
  FRESH: "Fraîche",
  STALE: "Obsolète",
  UNKNOWN: "Inconnue",
};

export const alertLabels: Record<AlertLevel, string> = {
  NOMINAL: "Nominal",
  WARNING: "Vigilance",
  CRITICAL: "Critique",
};

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function formatRatio(ratio: number | null | undefined): string {
  return ratio === null || ratio === undefined || !Number.isFinite(ratio)
    ? "N/D"
    : `${Math.round(ratio * 100)} %`;
}

export function formatReading(reading: FieldReading | undefined): string {
  if (!reading) return "N/D";
  if (reading.text) return reading.text;
  if (reading.bare) return reading.bare;
  if (reading.on !== null) return reading.on ? "Oui" : "Non";
  return "N/D";
}

export function formatNumber(
  value: number | null | undefined,
  maximumFractionDigits = 1,
): string {
  return value === null || value === undefined || !Number.isFinite(value)
    ? "N/D"
    : new Intl.NumberFormat("fr-FR", { maximumFractionDigits }).format(value);
}

export function formatAge(ageMs: number | null): string {
  if (ageMs === null || !Number.isFinite(ageMs)) return "N/D";
  if (ageMs < 1000) return "à l’instant";
  return `il y a ${(ageMs / 1000).toFixed(1)} s`;
}

export function formatSequence(sequence: number | null): string {
  return sequence === null ? "N/D" : `#${new Intl.NumberFormat("fr-FR").format(sequence)}`;
}

export function humanizeEnum(value: string | null): string {
  if (!value) return "N/D";
  const label = value.replaceAll("_", " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function fieldLabel(fieldId: string, reading?: FieldReading): string {
  return reading?.long_label ?? reading?.label ?? fieldId.replaceAll("_", " ");
}

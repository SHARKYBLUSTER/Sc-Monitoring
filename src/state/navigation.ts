import type { Context, ViewId } from "../types";

export type Navigation = ViewId | "auto";
export type HeaderMode = "onfoot" | "seated" | "minimal";

export const NAVIGATION: readonly { id: Navigation; label: string }[] = [
  { id: "auto", label: "Suivi automatique" },
  { id: "status", label: "Connexion" },
  { id: "actor", label: "A pied" },
  { id: "quantum", label: "Navigation quantique" },
  { id: "pilot", label: "Scanning" },
  { id: "combat", label: "Combat" },
  { id: "settings", label: "Réglages" },
];

export const MONITORING_NAVIGATION = NAVIGATION.filter(
  (item) => item.id !== "status" && item.id !== "settings",
);
export const APPLICATION_NAVIGATION = NAVIGATION.filter(
  (item) => item.id === "status" || item.id === "settings",
);

const navigationIds = new Set<string>(NAVIGATION.map((item) => item.id));

export function isNavigation(value: unknown): value is Navigation {
  return typeof value === "string" && navigationIds.has(value);
}

export function viewForContext(context: Context): ViewId {
  switch (context) {
    case "ON_FOOT":
    case "EVA":
      return "actor";
    case "QUANTUM":
      return "quantum";
    case "PILOT":
      return "pilot";
    case "COMBAT":
    case "GUNNER":
      return "combat";
    case "TURRET":
    case "CREW":
      return "status";
    default:
      return "status";
  }
}

export function headerModeFor(view: ViewId, locomotion: string | null): HeaderMode {
  if (view === "status" || view === "settings") return "minimal";
  return locomotion === "seated" ? "seated" : "onfoot";
}

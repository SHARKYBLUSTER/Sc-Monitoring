import { describe, expect, it } from "vitest";
import type { Context, ViewId } from "../types";
import { APPLICATION_NAVIGATION, headerModeFor, isNavigation, MONITORING_NAVIGATION, NAVIGATION, viewForContext, type HeaderMode } from "./navigation";

describe("navigation automatique", () => {
  it.each([
    ["FRONT_END", "status"],
    ["LOADING", "status"],
    ["ON_FOOT", "actor"],
    ["EVA", "actor"],
    ["QUANTUM", "quantum"],
    ["PILOT", "pilot"],
    ["COMBAT", "combat"],
    ["GUNNER", "combat"],
    ["TURRET", "status"],
    ["CREW", "status"],
    ["UNKNOWN", "status"],
  ] as [Context, string][]) ("route %s vers %s", (context, expected) => {
    expect(viewForContext(context)).toBe(expected);
  });
});

describe("commandes de vue du tray", () => {
  it("expose toutes les vues et le suivi automatique", () => {
    expect(NAVIGATION.map((item) => item.id)).toEqual([
      "auto",
      "status",
      "actor",
      "quantum",
      "pilot",
      "combat",
      "settings",
    ]);
    expect(NAVIGATION.find((item) => item.id === "pilot")?.label).toBe("Scanning");
    expect(NAVIGATION.find((item) => item.id === "combat")?.label).toBe("Combat");
    for (const item of NAVIGATION) expect(isNavigation(item.id)).toBe(true);
  });

  it("sépare les vues de monitoring des vues application dans le menu SC", () => {
    expect(MONITORING_NAVIGATION.map((item) => item.id)).toEqual([
      "auto",
      "actor",
      "quantum",
      "pilot",
      "combat",
    ]);
    expect(APPLICATION_NAVIGATION.map((item) => item.id)).toEqual(["status", "settings"]);
  });

  it("refuse les identifiants d’événement inconnus", () => {
    expect(isNavigation("trigger-game-action")).toBe(false);
    expect(isNavigation("turret")).toBe(false);
    expect(isNavigation("crew")).toBe(false);
    expect(isNavigation(null)).toBe(false);
    expect(isNavigation(undefined)).toBe(false);
  });
});

describe("mode du header", () => {
  it.each([
    ["actor", "on_foot", "onfoot"],
    ["actor", "eva", "onfoot"],
    ["combat", "on_foot", "onfoot"],
    ["actor", "seated", "seated"],
    ["quantum", "seated", "seated"],
    ["pilot", "seated", "seated"],
    ["combat", "seated", "seated"],
    ["status", "seated", "minimal"],
    ["settings", "seated", "minimal"],
    ["status", "on_foot", "minimal"],
    ["settings", "on_foot", "minimal"],
    ["actor", null, "onfoot"],
  ] as [ViewId, string | null, HeaderMode][]) (
    "résout %s avec locomotion %s vers %s",
    (view, locomotion, expected) => {
      expect(headerModeFor(view, locomotion)).toBe(expected);
    },
  );
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "./services/defaults";
import { mockApi } from "./services/mockApi";
import { SettingsView } from "./views/SettingsView";
import type { Context, MonitoringSnapshot } from "./types";

const monitoring = vi.hoisted(() => ({
  snapshot: null as MonitoringSnapshot | null,
}));

vi.mock("./state/useMonitoring", () => ({
  useMonitoring: () => ({
    snapshot: monitoring.snapshot,
    settings: null,
    setSettings: () => undefined,
    settingsError: null,
    setSettingsError: () => undefined,
    pollingError: null,
    setPollingError: () => undefined,
    reloadSettings: () => Promise.resolve(),
    retrySnapshot: () => undefined,
  }),
}));

import App from "./App";

async function renderApp(
  playerName: string,
  kind: Context = "ON_FOOT",
  locomotion: string | null = kind === "ON_FOOT" ? "on_foot" : "seated",
): Promise<string> {
  await mockApi.connect();
  const snapshot = await mockApi.getSnapshot();
  monitoring.snapshot = {
    ...snapshot,
    context: {
      ...snapshot.context,
      kind,
      raw_kind: kind,
      locomotion,
      player_name: playerName,
    },
  };
  return renderToStaticMarkup(createElement(App));
}

describe("header de l’application", () => {
  it("affiche le logo sans badge de connexion dans le header", async () => {
    const html = await renderApp("Aurora MR");
    const header = html.slice(html.indexOf('<header class="app-header">'), html.indexOf("</header>"));

    expect(header).toContain("brand-menu-trigger");
    expect(header).toContain("vital-constants");
    expect(header).not.toContain("status-badge");
    expect(header).not.toContain("status-badges");
    expect(header).not.toContain("Connecté");
    expect(header).not.toContain("player-handle");
    expect(header).not.toContain("header-actions");
    expect(header).not.toContain("Aurora MR");
    expect(header.indexOf("brand-menu-trigger")).toBeLessThan(header.indexOf("vital-constants"));
    expect(html.match(/class="status-badge /g)).toBeNull();
  });

  it("place le handle dans la carte UEC au-dessus du solde, vide si absent", async () => {
    const received = await renderApp("Aurora MR");

    expect(received.indexOf("actor-uec-panel")).toBeLessThan(received.indexOf("Player handle"));
    expect(received.indexOf("Player handle")).toBeLessThan(received.indexOf("UEC Balance"));
    expect(received).toContain('title="Aurora MR">Aurora MR</dd>');

    const empty = await renderApp("");
    expect(empty).toContain('<dt>Player handle</dt><dd class="value-neutral" data-tone="neutral"></dd>');
    expect(empty).not.toContain('<dt>Player handle</dt><dd class="value-neutral" data-tone="neutral">N/D</dd>');
  });

  it("ajoute les quatre états de vol aux neuf états du véhicule dans le header Combat", async () => {
    const html = await renderApp("Aurora MR", "COMBAT");
    const header = html.slice(html.indexOf('<header class="app-header">'), html.indexOf("</header>"));

    expect(header.match(/gauge-compact/g)).toHaveLength(2);
    expect(header.match(/vehicle-power-state vehicle-power-/g)).toHaveLength(9);
    expect(header.match(/data-power-state="on"/g)).toHaveLength(5);
    expect(header.match(/data-power-state="off"/g)).toHaveLength(4);
    expect(header.match(/vehicle-flight-state vehicle-flight-/g)).toHaveLength(4);
    expect(header.match(/data-flight-level="green"/g)).toHaveLength(2);
    expect(header.match(/data-flight-level="yellow"/g)).toHaveLength(1);
    expect(header.match(/data-flight-level="gray"/g)).toHaveLength(1);
    expect(header).toContain('aria-label="État de vol du véhicule"');
    expect(header).toContain('aria-label="Atterri : AIR"');
    expect(header).toContain('aria-label="Train d’atterrissage : DEPLOYED"');
    expect(header).toContain('aria-label="VTOL : DEPLOYING"');
    expect(header).toContain('aria-label="Transformation : RETRACTED"');
    expect(header).toContain('aria-label="Alimentation du véhicule"');
    expect(header).toContain('aria-label="Centrale : ON"');
    expect(header).toContain('aria-label="Moteurs : OFF"');
    expect(header).not.toContain("Faim");
    expect(header).not.toContain("Soif");
  });

  it("utilise le header seated dans une vue autre que Combat", async () => {
    const html = await renderApp("Aurora MR", "QUANTUM", "seated");
    const header = html.slice(html.indexOf('<header class="app-header">'), html.indexOf("</header>"));

    expect(html).toContain("quantum-view");
    expect(header.match(/gauge-compact/g)).toHaveLength(2);
    expect(header.match(/vehicle-power-state vehicle-power-/g)).toHaveLength(9);
    expect(header.match(/vehicle-flight-state vehicle-flight-/g)).toHaveLength(4);
    expect(header).not.toContain("Faim");
    expect(header).not.toContain("Soif");
  });

  it("conserve le header on foot même pour la vue Combat si locomotion = on_foot", async () => {
    const html = await renderApp("Aurora MR", "COMBAT", "on_foot");
    const header = html.slice(html.indexOf('<header class="app-header">'), html.indexOf("</header>"));

    expect(header).toContain('class="vital-constants"');
    expect(header.match(/gauge-compact/g)).toHaveLength(4);
    expect(header).toContain("Faim");
    expect(header).toContain("Soif");
    expect(header).not.toContain("vehicle-power-state");
    expect(header).not.toContain("vehicle-flight-state");
  });

  it("masque tout le bloc central dans Connexion même en seated", async () => {
    const html = await renderApp("Aurora MR", "UNKNOWN", "seated");
    const header = html.slice(html.indexOf('<header class="app-header">'), html.indexOf("</header>"));

    expect(html).toContain("Centre de connexion");
    expect(header).toContain("brand-menu-trigger");
    expect(header).not.toContain("status-badge");
    expect(header).not.toContain("Connecté");
    expect(header.match(/class="status-badge /g)).toBeNull();
    expect(header).not.toContain("vital-constants");
    expect(header).not.toContain("gauge-compact");
    expect(header).not.toContain("vehicle-power-state");
    expect(header).not.toContain("vehicle-flight-state");
  });
});

describe("routage EVA", () => {
  it("affiche la vue A pied avec le header on foot", async () => {
    const html = await renderApp("Aurora MR", "EVA", "eva");
    const header = html.slice(html.indexOf('<header class="app-header">'), html.indexOf("</header>"));

    expect(html).toContain('<h1 class="sr-only">A pied</h1>');
    expect(html).toContain("actor-on-foot-view");
    expect(html).not.toContain("Centre de connexion");
    expect(header.match(/gauge-compact/g)).toHaveLength(4);
    expect(header).not.toContain("vehicle-power-state");
    expect(header).not.toContain("vehicle-flight-state");
  });
});

describe("vue Réglages", () => {
  it("n’affiche plus l’accroche SC // MONITORING", () => {
    const html = renderToStaticMarkup(
      createElement(SettingsView, { settings: DEFAULT_SETTINGS, onSaved: () => undefined }),
    );

    expect(html).toContain("<h1>Réglages</h1>");
    expect(html).not.toContain("SC // MONITORING");
  });
});

describe("vue Scanning", () => {
  it("remplace l’ancienne vue Pilotage par la structure Combat et ses instruments de vol", async () => {
    const html = await renderApp("Aurora MR", "PILOT");
    const header = html.slice(html.indexOf('<header class="app-header">'), html.indexOf("</header>"));

    expect(html).toContain('<h1 class="sr-only">Scanning</h1>');
    expect(html).toContain('data-view="scanning"');
    expect(html.match(/data-flight-instrument=/g)).toHaveLength(8);
    expect(html).toContain('aria-label="Vol"');
    expect(html).not.toContain("combat-weapons-panel");
    expect(html).not.toContain("page-header");
    expect(header.match(/gauge-compact/g)).toHaveLength(2);
    expect(header.match(/vehicle-power-state vehicle-power-/g)).toHaveLength(9);
    expect(header.match(/vehicle-flight-state vehicle-flight-/g)).toHaveLength(4);
    expect(header).not.toContain("Faim");
    expect(header).not.toContain("Soif");
  });
});

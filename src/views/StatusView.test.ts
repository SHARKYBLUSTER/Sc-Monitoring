import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mockApi } from "../services/mockApi";
import { APP_VERSION } from "../services/version";
import type { MonitoringSnapshot } from "../types";
import { StatusView } from "./StatusView";

async function connectedSnapshot(): Promise<MonitoringSnapshot> {
  await mockApi.connect();
  return mockApi.getSnapshot();
}

function renderStatus(snapshot: MonitoringSnapshot, busy = false): string {
  return renderToStaticMarkup(
    createElement(StatusView, {
      snapshot,
      series: {},
      busy,
      onConnect: () => undefined,
      onDisconnect: () => undefined,
      onOpenSettings: () => undefined,
    }),
  );
}

describe("vue Centre de connexion", () => {
  it("affiche seulement deux cartes compactes sans titre visible", async () => {
    const html = renderStatus(await connectedSnapshot());

    expect(html).toContain("status-connection-view");
    expect(html).toContain('<h1 class="sr-only">Centre de connexion</h1>');
    expect(html.match(/<section class="panel[ "]/g)).toHaveLength(2);
    expect(html.match(/<header class="panel-header"/g)).toBeNull();
    expect(html).toContain('aria-label="Liaison telemetry"');
    expect(html).toContain('aria-label="Contexte détecté"');
    expect(html).not.toContain("page-header");
    expect(html.match(/class="field-row"/g)).toHaveLength(15);
    expect(html).toContain(
      `<dt>Version SC Monitoring</dt><dd class="value-neutral" data-tone="neutral">${APP_VERSION}</dd>`,
    );
    for (const removed of ["Santé rapide", "Contrat suivi", "Confidentialité et périmètre"]) {
      expect(html).not.toContain(removed);
    }
    expect(html).toContain("Se déconnecter");
    expect(html).toContain("Lecture via");
    expect(html).toContain("Contexte brut");
  });

  it("colore le statut selon la connexion et la fraîcheur", async () => {
    const snapshot = await connectedSnapshot();
    const cases = [
      ["OFFLINE", "unknown", "Hors ligne"],
      ["CONNECTING", "warning", "Connexion"],
      ["CONNECTED", "blue", "Connecté"],
      ["AUTH_REQUIRED", "warning", "Passphrase requise"],
      ["ERROR", "critical", "Erreur"],
    ] as const;

    for (const [connection, tone, label] of cases) {
      const html = renderStatus({ ...snapshot, connection, freshness: "FRESH" });
      expect(html).toContain(
        `<dt>Connexion</dt><dd class="value-${tone}" data-tone="${tone}">${label}</dd>`,
      );
    }

    const stale = renderStatus({ ...snapshot, connection: "CONNECTED", freshness: "STALE" });
    expect(stale).toContain(
      '<dt>Connexion</dt><dd class="value-warning" data-tone="warning">Connecté</dd>',
    );
  });

  it("conserve les actions selon l’état de connexion", async () => {
    const snapshot = await connectedSnapshot();
    const auth = renderStatus({ ...snapshot, connection: "AUTH_REQUIRED" });
    expect(auth).toContain("Connecter");
    expect(auth).toContain("Gérer la passphrase");

    const offline = renderStatus({ ...snapshot, connection: "OFFLINE" });
    expect(offline).toContain("Connecter");
    expect(offline).not.toContain("Gérer la passphrase");

    const busy = renderStatus(snapshot, true);
    expect(busy).toContain("Se déconnecter");
    expect(busy).toContain('disabled=""');
  });
});

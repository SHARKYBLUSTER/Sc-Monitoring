import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FieldReading, MonitoringSnapshot } from "../types";
import { QuantumView } from "./QuantumView";

function reading(text: string, value: number | null = null): FieldReading {
  return {
    label: text,
    long_label: null,
    kind: "scalar",
    text,
    bare: text,
    unit: null,
    value,
    max: null,
    ratio: null,
    on: null,
    level: null,
  };
}

function ratioReading(ratio: number): FieldReading {
  const value = Math.round(ratio * 100);
  return {
    ...reading(`${value} %`, value),
    kind: "gauge",
    unit: "%",
    max: 100,
    ratio,
  };
}

function boolReading(text: string, on: boolean): FieldReading {
  return { ...reading(text), kind: "bool", on };
}

const snapshot: MonitoringSnapshot = {
  snapshot_version: 2,
  sdk_schema: "sc.game.telemetry.v1",
  sdk_tag: "sc-5.0.4",
  snapshot_created_unix_ms: 0,
  connection: "CONNECTED",
  connection_detail: null,
  freshness: "FRESH",
  frame_sequence: 1,
  frame_age_ms: 0,
  last_progress_unix_ms: 0,
  fields: {
    h2_fuel: ratioReading(0.71),
    qt_fuel: ratioReading(0.64),
    boost_reserves: ratioReading(0.78),
    hull: ratioReading(0.88),
    shields: ratioReading(0.56),
    qt_state: reading("Disponible"),
    qt_dest: reading("Port Olisar"),
    qt_eta: reading("42 s", 42),
    qt_dist: reading("12.4 Mm", 12.4),
    qt_spool: ratioReading(0.82),
    qt_calib: ratioReading(0.94),
    veh_name: reading("Vaisseau de démonstration"),
    veh_class: reading("Vaisseau spatial"),
    veh_manufacturer: reading("CIG"),
    veh_type: reading("Vaisseau spatial"),
    is_landed: boolReading("Non", false),
    gear: boolReading("Non", false),
    vtol: boolReading("Non", false),
    transformation: reading("Aucune"),
    lights: boolReading("Oui", true),
    doors_open: boolReading("Non", false),
    doors_lock: boolReading("Oui", true),
  },
  context: {
    kind: "QUANTUM",
    raw_kind: "QUANTUM",
    locomotion: "seated",
    crew_role: "pilot",
    operator_mode: "quantum_navigation",
    seat_name: "Pilote",
    player_name: "Aurora MR",
    vehicle_name: "Vaisseau de démonstration",
    vehicle_type: "spaceship",
    menu_open: false,
  },
  weapons: null,
  tracked_contract: null,
  alerts: [],
};

function renderQuantum(current: MonitoringSnapshot): string {
  return renderToStaticMarkup(createElement(QuantumView, { snapshot: current }));
}

describe("vue Navigation quantique", () => {
  it("affiche les ressources, la navigation puis le vaisseau dans trois panneaux", () => {
    const html = renderQuantum(snapshot);

    expect(html).toContain('<h1 class="sr-only">Navigation quantique</h1>');
    expect(html).toContain("quantum-grid");
    expect(html.match(/<section class="panel[ "]/g)).toHaveLength(3);
    expect(html.match(/class="gauge /g)).toHaveLength(5);
    expect(html.match(/class="field-row"/g)).toHaveLength(15);
    expect(html.match(/class="ratio-row"/g)).toHaveLength(2);
    expect(html.match(/class="environment-context-item"/g)).toHaveLength(3);
    expect(html.indexOf("Ressources essentielles")).toBeLessThan(html.indexOf("Navigation quantique</h2>"));
    expect(html.indexOf("Navigation quantique</h2>")).toBeLessThan(html.indexOf("Vaisseau</h2>"));
    for (const value of [
      "71 %",
      "64 %",
      "78 %",
      "88 %",
      "56 %",
      "Disponible",
      "Port Olisar",
      "42 s",
      "12.4 Mm",
      "82 %",
      "94 %",
      "Seated",
      "Quantum",
      "Pilote",
      "Vaisseau de démonstration",
      "Portes verrouillées",
    ]) {
      expect(html).toContain(value);
    }
    expect(html.match(/data-tone="neutral"/g)).toHaveLength(15);
    expect(html).not.toContain("page-header");
    expect(html).not.toContain("Constantes vitales");
    expect(html).not.toContain("panel-alerts");
  });

  it("conserve les couleurs techniques des ressources", () => {
    const html = renderQuantum({
      ...snapshot,
      fields: {
        ...snapshot.fields,
        h2_fuel: ratioReading(0.2),
        shields: ratioReading(0.05),
      },
    });

    expect(html).toContain("gauge-warning gauge-compact");
    expect(html).toContain("gauge-critical gauge-compact");
  });

  it("affiche les données absentes en gris sans les transformer en zéro", () => {
    const fields = { ...snapshot.fields };
    delete fields.h2_fuel;
    delete fields.qt_dest;
    delete fields.veh_name;
    const html = renderQuantum({
      ...snapshot,
      fields,
      context: { ...snapshot.context, operator_mode: null },
    });

    expect(html).toContain("gauge-unknown gauge-compact");
    expect(html.match(/<dd class="value-unknown" data-tone="unknown">N\/D<\/dd>/g)).toHaveLength(2);
    expect(html).toContain('<dd class="value-unknown">N/D</dd>');
    expect(html).not.toContain(">0 %</strong>");
  });
});

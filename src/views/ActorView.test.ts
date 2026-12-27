import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FieldReading, MonitoringSnapshot } from "../types";
import { ActorView } from "./ActorView";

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

const snapshot: MonitoringSnapshot = {
  snapshot_version: 1,
  sdk_schema: "sc.game.telemetry.v1",
  sdk_tag: "sc-5.0.4",
  snapshot_created_unix_ms: 0,
  connection: "CONNECTED",
  connection_detail: null,
  freshness: "FRESH",
  frame_sequence: 1,
  frame_age_ms: 0,
  fields: {
    heart_rate: reading("72 bpm", 72),
    body_temp: reading("37 °C", 37),
    intoxication: { ...reading("SOBER", 0), kind: "count" },
    ambient_radiation: reading("0 R/s", 0),
    ext_temp: reading("20 °C", 20),
    breathable: { ...reading("BREATHABLE"), kind: "bool", on: true },
    pressure: reading("1013 hPa", 1013),
    gravity: reading("0.99 g", 0.99),
    atmo_density: reading("1.0 kg/m³", 1),
    location: reading("Orbite — Stanton"),
    location_system: reading("Stanton"),
    jurisdiction: reading("UEE"),
    armistice_zone: { ...reading("OPEN"), kind: "bool", on: false },
    crime_stat: { ...reading("0", 0), kind: "count" },
    uec: {
      ...reading("42 aUEC", 42),
      kind: "count",
      long_label: "UEC Balance",
      bare: "42",
      unit: "aUEC",
    },
  },
  context: {
    kind: "ON_FOOT",
    raw_kind: "ON_FOOT",
    locomotion: "on_foot",
    crew_role: null,
    operator_mode: null,
    seat_name: null,
    player_name: "Aurora MR",
    vehicle_name: null,
    vehicle_type: null,
    menu_open: false,
  },
  weapons: null,
  tracked_contract: {
    revision: 1,
    title: "URGENT CONVOY REFUEL",
    objective: "Go to Asteroid Mining Base",
    objectives_completed: 0,
    objectives_total: 1,
    pending: false,
  },
  alerts: [{ field_id: "health", level: "CRITICAL", ratio: 0.1 }],
};

function renderActor(current: MonitoringSnapshot): string {
  return renderToStaticMarkup(
    createElement(ActorView, {
      snapshot: current,
      series: { health: [{ t: 1, value: 0.1 }] },
    }),
  );
}

describe("vue A pied", () => {
  it("affiche les cinq cartes, le solde UEC et le contrat sans sous-titre", () => {
    const html = renderActor(snapshot);

    expect(html).toContain("actor-on-foot-view");
    expect(html).toContain("actor-grid");
    expect(html).toContain("actor-position-stack");
    expect(html).toContain('<h1 class="sr-only">A pied</h1>');
    expect(html.match(/<section class="panel[ "]/g)).toHaveLength(5);
    expect(html.match(/class="field-row"/g)).toHaveLength(12);
    expect(html.match(/<li class="environment-card /g)).toHaveLength(9);
    expect(html.match(/class="environment-card-icon"/g)).toHaveLength(9);
    expect(html.match(/class="environment-card-arc"/g)).toHaveLength(9);
    expect(html.match(/class="environment-card-visual"/g)).toHaveLength(9);
    expect(html.match(/class="environment-card-grid body-card-grid"/g)).toHaveLength(1);
    expect(html).not.toContain("environment-context-item");
    expect(html.match(/<header class="panel-header"/g)).toHaveLength(1);
    for (const title of ["Mesures corporelles", "Environnement", "Position et juridiction", "uec_balance"]) {
      expect(html).toContain(`aria-label="${title}"`);
      expect(html).not.toContain(`>${title}</h2>`);
    }
    for (const label of ["Locomotion", "Mode opérateur", "Siège"]) {
      expect(html).not.toContain(label);
    }
    expect(html).toContain('aria-label="United Earth Credits balance"');
    expect(html.indexOf("Player handle")).toBeLessThan(html.indexOf("UEC Balance"));
    expect(html).toContain('title="Aurora MR">Aurora MR</dd>');
    expect(html.indexOf("actor-uec-panel")).toBeLessThan(html.indexOf("actor-contract-panel"));
    expect(html).toContain(">Contrat suivi</h2>");
    expect(html).not.toContain("Présent en mémoire vive uniquement");
    for (const value of [
      "72 bpm",
      "37 °C",
      "SOBER",
      "Drug level · niveau 0",
      "0 R/s",
      "20 °C",
      "SAFE",
      "1013 hPa",
      "0.99 g",
      "1.0 kg/m³",
      "Orbite — Stanton",
      "Stanton",
      "UEE",
      "OPEN",
      "0",
      "Player handle",
      "Aurora MR",
      "UEC Balance",
      "42 aUEC",
      "URGENT CONVOY REFUEL",
      "Go to Asteroid Mining Base",
      "0 / 1",
      "Non",
    ]) {
      expect(html).toContain(value);
    }
    expect(html).toContain('title="Drug level · niveau 0 : SOBER"');
    expect(html.match(/data-danger-level="green"/g)).toHaveLength(9);
    expect(html.match(/data-tone="neutral"/g)).toHaveLength(4);
    expect(html.match(/data-tone="green"/g)).toHaveLength(2);
    expect(html.match(/data-tone="red"/g)).toHaveLength(1);
    expect(html.match(/data-tone="nominal"/g)).toHaveLength(5);
    expect(html).toContain('<dd class="value-red" data-tone="red">OPEN</dd>');
    expect(html).not.toContain("linearGradient");
    expect(html).not.toContain("page-header");
    expect(html).not.toContain("Constantes vitales");
    expect(html).not.toContain("Tendances volatiles");
    expect(html).not.toContain("mini-curve");
    expect(html).not.toContain("panel-alerts");
    expect(html).not.toContain("CRITICAL");
  });

  it("applique les couleurs de danger aux cartes et aux lignes de juridiction", () => {
    const dangerous: MonitoringSnapshot = {
      ...snapshot,
      fields: {
        ...snapshot.fields,
        heart_rate: reading("151 bpm", 151),
        body_temp: reading("38.1 °C", 38.1),
        intoxication: { ...reading("MILD", 1), kind: "count" },
        ambient_radiation: reading("0.7", 0.7),
        ext_temp: reading("40.1 °C", 40.1),
        breathable: { ...reading("HAZARDOUS"), kind: "bool", on: false },
        pressure: reading("1201 hPa", 1201),
        gravity: reading("1.51 g", 1.51),
        atmo_density: reading("3.51 kg/m³", 3.51),
        jurisdiction: reading("Ungoverned"),
        crime_stat: { ...reading("2", 2), kind: "count" },
      },
    };
    const html = renderActor(dangerous);

    expect(html.match(/data-danger-level="blue"/g)).toHaveLength(2);
    expect(html.match(/data-danger-level="yellow"/g)).toHaveLength(2);
    expect(html.match(/data-danger-level="orange"/g)).toHaveLength(2);
    expect(html.match(/data-danger-level="red"/g)).toHaveLength(3);
    expect(html).not.toContain('data-danger-level="green"');
    for (const label of [
      "Fréquence cardiaque : 151 bpm — Danger critique",
      "Température corporelle : 38.1 °C — Vigilance",
      "Drug level · niveau 1 : MILD — Vigilance faible",
      "Radiation ambiante : 0.7 — Danger",
      "Température externe : 40.1 °C — Vigilance faible",
      "Atmosphère respirable : HAZARDOUS — Danger critique",
      "Pression : 1201 hPa — Danger",
      "Gravité : 1.51 g — Vigilance",
      "Densité atmosphérique : 3.51 kg/m³ — Danger critique",
    ]) {
      expect(html).toContain(`aria-label="${label}"`);
    }
    expect(html).toContain('<dd class="value-red" data-tone="red">Ungoverned</dd>');
    expect(html).toContain('<dd class="value-red" data-tone="red">OPEN</dd>');
    expect(html).toContain('<dd class="value-yellow" data-tone="yellow">2</dd>');
  });

  it("conserve le texte drug level sans inventer un niveau numérique absent", () => {
    const textOnly: MonitoringSnapshot = {
      ...snapshot,
      fields: {
        ...snapshot.fields,
        intoxication: { ...reading("MILD"), kind: "count", value: null },
      },
    };
    const textHtml = renderActor(textOnly);
    expect(textHtml).toContain('title="Drug level : MILD"');
    expect(textHtml).not.toContain("Drug level · niveau");

    const fields = { ...snapshot.fields };
    delete fields.intoxication;
    const missingHtml = renderActor({ ...snapshot, fields });
    expect(missingHtml).toContain('title="Drug level : N/D"');
    expect(missingHtml).not.toContain("Drug level · niveau");
  });

  it("affiche un état vide lorsqu’aucun contrat n’est suivi", () => {
    const html = renderActor({ ...snapshot, tracked_contract: null });

    expect(html).toContain(">Contrat suivi</h2>");
    expect(html).toContain("Aucun contrat suivi dans la frame courante.");
    expect(html.match(/class="field-row"/g)).toHaveLength(7);
    expect(html).toContain("42 aUEC");
    expect(html).not.toContain("Présent en mémoire vive uniquement");
    expect(html).not.toContain("URGENT CONVOY REFUEL");
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FieldReading, MonitoringSnapshot } from "../types";
import { CombatView } from "./CombatView";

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
  return { ...reading(`${value} %`, value), kind: "gauge", unit: "%", max: 100, ratio };
}

function scalarReading(value: number, unit: string, digits = 1): FieldReading {
  const bare = value.toFixed(digits);
  return {
    ...reading(`${bare}${unit ? ` ${unit}` : ""}`, value),
    bare,
    unit: unit || null,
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
    hull: ratioReading(0.88),
    shields: ratioReading(0.56),
    shield_front: ratioReading(0.62),
    shield_back: ratioReading(0.58),
    shield_left: ratioReading(0.52),
    shield_right: ratioReading(0.66),
    speed: scalarReading(120, "m/s"),
    alt: scalarReading(840, "m", 0),
    radar_alt: scalarReading(835, "m", 0),
    vsi: scalarReading(-2.5, "m/s"),
    heading: scalarReading(270, "°", 0),
    g_current: scalarReading(1.2, "g"),
    g_max: scalarReading(4.2, "g"),
    master_mode: reading("COMBAT"),
    ifcs_coupled: boolReading("ON", true),
    ifcs_stability: boolReading("ON", true),
    ifcs_esp: boolReading("ON", true),
    ifcs_gravity_comp: boolReading("ON", true),
    ifcs_g_safe: boolReading("ON", true),
    ifcs_speed_limiter: boolReading("OFF", false),
    ifcs_cruise: boolReading("OFF", false),
    ifcs_spacebrake_boost: boolReading("ON", true),
    doors_open: { ...reading("CLOSED"), kind: "enum" },
    doors_lock: { ...reading("LOCKED"), kind: "enum" },
    boost_reserves: ratioReading(1),
    boost_output: ratioReading(0),
    boost_engaged: boolReading("OFF", false),
    boost_critical: boolReading("NO", false),
    master_spooled: boolReading("READY", true),
    wpn_gimbal: boolReading("ON", true),
    wpn_ready_count: { ...reading("0", 0), kind: "count" },
    wpn_total_count: { ...reading("6", 6), kind: "count" },
    wpn_preset_name: reading("N/A"),
    wpn_decoys: { ...reading("12", 12), kind: "count" },
    wpn_noise: { ...reading("8", 8), kind: "count" },
    ann_hit: reading("NOMINAL"),
    ann_prox: reading("NOMINAL"),
    ann_misl: reading("NOMINAL"),
    ann_radr: reading("NOMINAL"),
  },
  context: {
    kind: "COMBAT",
    raw_kind: "COMBAT",
    locomotion: "seated",
    crew_role: "pilot",
    operator_mode: "combat",
    seat_name: "Pilote",
    player_name: "Aurora MR",
    vehicle_name: "Vaisseau de démonstration",
    vehicle_type: "spaceship",
    menu_open: false,
  },
  weapons: {
    preset_index: 0,
    preset_name: "",
    weapons: [
      { name: "Répéteur S1", powered: true, ready_to_fire: false, in_preset: true },
      { name: "Laser S2", powered: true, ready_to_fire: false, in_preset: true },
      { name: "Répéteur S3", powered: true, ready_to_fire: false, in_preset: true },
      { name: "Laser S4", powered: true, ready_to_fire: false, in_preset: false },
      { name: "Répéteur S5", powered: true, ready_to_fire: false, in_preset: true },
      { name: "Laser S6", powered: true, ready_to_fire: false, in_preset: true },
    ],
    countermeasures: [{ kind: "decoy", amount: 12 }, { kind: "noise", amount: 8 }],
  },
  tracked_contract: null,
  alerts: [],
};

function renderCombat(current: MonitoringSnapshot): string {
  return renderToStaticMarkup(createElement(CombatView, { snapshot: current }));
}

function renderScanning(current: MonitoringSnapshot): string {
  return renderToStaticMarkup(createElement(CombatView, {
    snapshot: current,
    variant: "scanning",
  }));
}

describe("vue Combat", () => {
  it("masque les titres et affiche les voyants, histogrammes, portes, boost et armes", () => {
    const html = renderCombat(snapshot);

    expect(html).toContain('<h1 class="sr-only">Combat</h1>');
    expect(html).toContain("combat-grid");
    expect(html.match(/<section class="panel[ "]/g)).toHaveLength(3);
    expect(html.match(/class="panel-header"/g)).toBeNull();
    expect(html.match(/<h2/g)).toBeNull();
    expect(html).toContain('aria-label="Intégrité du vaisseau"');
    expect(html).toContain('aria-label="FCS et aides de vol"');
    expect(html).toContain('aria-label="Armes"');
    expect(html.indexOf('aria-label="Intégrité du vaisseau"')).toBeLessThan(html.indexOf('aria-label="FCS et aides de vol"'));
    expect(html.indexOf('aria-label="FCS et aides de vol"')).toBeLessThan(html.indexOf('aria-label="Armes"'));
    expect(html.match(/class="combat-annunciator /g)).toHaveLength(4);
    expect(html.match(/data-level="blue"/g)).toHaveLength(4);
    expect(html.match(/data-flashing="false"/g)).toHaveLength(4);
    expect(html.match(/class="combat-annunciator-row/g)).toHaveLength(2);
    expect(html.match(/class="field-row"/g)).toHaveLength(18);
    expect(html.match(/data-ratio-level="nominal"/g)).toHaveLength(4);
    expect(html).not.toContain('data-ratio-level="yellow"');
    expect(html).not.toContain("combat-integrity-summary");
    expect(html).not.toContain("combat-integrity-gauge");
    expect(html).not.toContain('style="width:96px;height:96px"');
    expect(html.match(/role="meter"/g)).toHaveLength(5);
    expect(html.indexOf("combat-annunciator-row")).toBeLessThan(html.indexOf('data-annunciator="HIT"'));
    expect(html.indexOf('data-annunciator="HIT"')).toBeLessThan(html.indexOf('data-annunciator="PROXIMITY"'));
    expect(html.indexOf('data-annunciator="PROXIMITY"')).toBeLessThan(html.indexOf("combat-annunciator-secondary"));
    expect(html.indexOf("combat-annunciator-secondary")).toBeLessThan(html.indexOf('data-annunciator="MISL"'));
    expect(html.indexOf('data-annunciator="MISL"')).toBeLessThan(html.indexOf('data-annunciator="RADR"'));
    expect(html.indexOf('data-annunciator="RADR"')).toBeLessThan(html.indexOf("combat-shield-histogram"));
    expect(html).not.toContain("combat-proximity-indicator");
    expect(html).toContain("combat-weapons-panel");
    expect(html).toContain('aria-label="Armes individuelles" tabindex="0"');
    expect(html.match(/<li>/g)).toHaveLength(6);
    for (const value of [
      "Avant",
      "Arrière",
      "Gauche",
      "Droit",
      "MISL",
      "RADR",
      "Mode maître",
      "Portes",
      "Verrouillage",
      "CLOSED",
      "LOCKED",
      "Réserves de boost",
      "100 % · OFF",
      "READY",
      "Gimbal",
      "ON",
      ">0</dd>",
      ">6</dd>",
      "N/A",
      "Répéteur S1",
      "Laser S4",
      "Laser S6",
      "Decoys",
      "Noise",
      "NOMINAL",
    ]) {
      expect(html).toContain(value);
    }
    expect(html).not.toContain("Assistance proximité");
    expect(html).not.toContain("Boost engagé");
    expect(html).toContain('data-boost-level="blue"');
    expect(html).toContain('data-boost-engaged="off"');
    expect(html).toContain('data-boost-critical="off"');
    expect(html).not.toContain("boost-status-flashing");
    expect(html).toContain('<dt>Mode maître</dt><dd class="value-unknown" data-tone="unknown">COMBAT</dd>');
    expect(html).toContain('<dt>IFCS couplé</dt><dd class="value-green" data-tone="green">ON</dd>');
    expect(html).toContain('<dt>Limiteur de vitesse</dt><dd class="value-red" data-tone="red">OFF</dd>');
    expect(html).toContain('<dt>Portes</dt><dd class="value-green" data-tone="green">CLOSED</dd>');
    expect(html).toContain('<dt>Verrouillage</dt><dd class="value-green" data-tone="green">LOCKED</dd>');
    expect(html).not.toContain("page-header");
    expect(html).not.toContain("mini-curve");
    expect(html).not.toContain("panel-alerts");
  });

  it.each([
    { reserves: 1, engaged: false, critical: false, level: "blue", status: "OFF", flashing: false },
    { reserves: 1, engaged: true, critical: false, level: "blue", status: "ENGAGED", flashing: false },
    { reserves: 0.75, engaged: false, critical: false, level: "yellow", status: "OFF", flashing: false },
    { reserves: 0.4, engaged: false, critical: false, level: "orange", status: "OFF", flashing: false },
    { reserves: 0.2, engaged: false, critical: false, level: "red", status: "OFF", flashing: false },
    { reserves: 1, engaged: true, critical: true, level: "red", status: "CRITICAL", flashing: true },
  ])("applique le niveau boost $level pour des réserves de $reserves", ({
    reserves,
    engaged,
    critical,
    level,
    status,
    flashing,
  }) => {
    const html = renderCombat({
      ...snapshot,
      fields: {
        ...snapshot.fields,
        boost_reserves: ratioReading(reserves),
        boost_engaged: boolReading(engaged ? "ENGAGED" : "OFF", engaged),
        boost_critical: boolReading(critical ? "CRITICAL" : "NO", critical),
      },
    });

    expect(html).toContain(`data-boost-level="${level}"`);
    expect(html).toContain(`data-boost-engaged="${engaged ? "on" : "off"}"`);
    expect(html).toContain(`data-boost-critical="${critical ? "on" : "off"}"`);
    expect(html).toContain(`aria-valuetext="${Math.round(reserves * 100)} % — ${status}"`);
    if (flashing) expect(html).toContain("boost-status-flashing");
    else expect(html).not.toContain("boost-status-flashing");
  });

  it("laisse une jauge boost absente grise sans inventer OFF ni clignotement", () => {
    const fields: Record<string, FieldReading> = { ...snapshot.fields };
    delete fields.boost_reserves;
    delete fields.boost_engaged;
    delete fields.boost_critical;
    const html = renderCombat({ ...snapshot, fields });

    expect(html).toContain('data-boost-level="unknown"');
    expect(html).toContain('data-boost-engaged="unknown"');
    expect(html).toContain('data-boost-critical="unknown"');
    expect(html).toContain('aria-valuetext="N/D — N/D"');
    expect(html).not.toContain("boost-status-flashing");
  });

  it("applique les couleurs et le clignotement selon la sévérité SDK", () => {
    const html = renderCombat({
      ...snapshot,
      fields: {
        ...snapshot.fields,
        ann_hit: reading("MAJOR ON"),
        ann_prox: reading("MINOR FLASHING"),
        ann_misl: reading("MINOR ON"),
        ann_radr: reading("MAJOR FLASHING"),
        shield_front: ratioReading(0.05),
      },
    });

    expect(html.match(/data-level="red"/g)).toHaveLength(2);
    expect(html.match(/data-level="yellow"/g)).toHaveLength(2);
    expect(html.match(/data-flashing="true"/g)).toHaveLength(2);
    expect(html.match(/data-flashing="false"/g)).toHaveLength(2);
    expect(html.match(/combat-annunciator-flashing/g)).toHaveLength(2);
    expect(html).toContain('aria-label="HIT : MAJOR ON — Alerte majeure"');
    expect(html).toContain('aria-label="PROXIMITY : MINOR FLASHING — Alerte mineure clignotante"');
    expect(html).toContain('aria-label="MISL : MINOR ON — Alerte mineure"');
    expect(html).toContain('aria-label="RADR : MAJOR FLASHING — Alerte majeure clignotante"');
    expect(html.match(/data-ratio-level="critical"/g)).toHaveLength(1);
    expect(html.match(/data-ratio-level="nominal"/g)).toHaveLength(3);
    expect(html).not.toContain('data-ratio-level="red"');
    expect(html).not.toContain('data-ratio-level="yellow"');
  });

  it("laisse les quatre voyants inconnus en gris sans inventer un état normal", () => {
    const fields: Record<string, FieldReading> = {
      ...snapshot.fields,
      ann_hit: reading("UNKNOWN"),
      ann_misl: reading("ANNUNCIATOR_STATE_UNSPECIFIED"),
    };
    delete fields.ann_prox;
    delete fields.ann_radr;
    const html = renderCombat({ ...snapshot, fields });

    expect(html.match(/data-level="unknown"/g)).toHaveLength(4);
    expect(html).not.toContain('data-level="blue"');
    expect(html).not.toContain('data-level="yellow"');
    expect(html).not.toContain('data-level="red"');
    expect(html).toContain('aria-label="HIT : UNKNOWN — Donnée indisponible"');
    expect(html).toContain('aria-label="PROXIMITY : N/D — Donnée indisponible"');
    expect(html).toContain('aria-label="RADR : N/D — Donnée indisponible"');
  });

  it("conserve zéro arme prête et distingue SPOOLING des données absentes", () => {
    const fields: Record<string, FieldReading> = { ...snapshot.fields, master_spooled: boolReading("SPOOLING", false) };
    delete fields.wpn_gimbal;
    const html = renderCombat({ ...snapshot, fields, weapons: null });

    expect(html).toContain('<dd class="value-neutral" data-tone="neutral">0</dd>');
    expect(html).toContain('<dd class="value-yellow" data-tone="yellow">SPOOLING</dd>');
    expect(html).toContain('<dd class="value-unknown" data-tone="unknown">N/D</dd>');
    expect(html).toContain("Aucune arme individuelle disponible.");
    expect(html).toContain('<dd class="value-unknown" data-tone="unknown">N/D</dd>');
  });
});

describe("carte centrale partagée", () => {
  it.each([
    { name: "Combat", render: renderCombat },
    { name: "Scanning", render: renderScanning },
  ])("applique les couleurs des états dans $name", ({ render }) => {
    const fields: Record<string, FieldReading> = {
      ...snapshot.fields,
      master_mode: reading("SCM"),
      ifcs_coupled: boolReading("OFF", false),
      ifcs_stability: boolReading("Non", false),
      ifcs_esp: boolReading("Oui", true),
      ifcs_cruise: reading("N/I"),
      doors_open: { ...reading("OPENED"), kind: "enum" },
      doors_lock: { ...reading("UNLOCKED"), kind: "enum" },
    };
    delete fields.ifcs_g_safe;
    const html = render({ ...snapshot, fields });

    expect(html).toContain('<dt>Mode maître</dt><dd class="value-unknown" data-tone="unknown">SCM</dd>');
    expect(html).toContain('<dt>IFCS couplé</dt><dd class="value-red" data-tone="red">OFF</dd>');
    expect(html).toContain('<dt>Stabilité assistée</dt><dd class="value-red" data-tone="red">Non</dd>');
    expect(html).toContain('<dt>ESP</dt><dd class="value-green" data-tone="green">Oui</dd>');
    expect(html).toContain('<dt>G-safe</dt><dd class="value-unknown" data-tone="unknown">N/D</dd>');
    expect(html).toContain('<dt>Croisière</dt><dd class="value-unknown" data-tone="unknown">N/I</dd>');
    expect(html).toContain('<dt>Portes</dt><dd class="value-red" data-tone="red">OPENED</dd>');
    expect(html).toContain('<dt>Verrouillage</dt><dd class="value-red" data-tone="red">UNLOCKED</dd>');
  });
});

describe("vue Scanning", () => {
  it("reprend les deux cartes Combat et remplace les armes par huit instruments de vol sans titres", () => {
    const html = renderScanning(snapshot);

    expect(html).toContain('<h1 class="sr-only">Scanning</h1>');
    expect(html).toContain('data-view="scanning"');
    expect(html).toContain("scanning-view");
    expect(html.match(/<section class="panel[ "]/g)).toHaveLength(3);
    expect(html.match(/class="panel-header"/g)).toBeNull();
    expect(html.match(/<h2/g)).toBeNull();
    expect(html.indexOf('aria-label="Intégrité du vaisseau"')).toBeLessThan(html.indexOf('aria-label="FCS et aides de vol"'));
    expect(html.indexOf('aria-label="FCS et aides de vol"')).toBeLessThan(html.indexOf('aria-label="Vol"'));
    expect(html).not.toContain('aria-label="Armes"');
    expect(html).not.toContain("combat-weapons-panel");
    expect(html).not.toContain("Armes individuelles");
    expect(html.match(/data-flight-instrument=/g)).toHaveLength(8);
    expect(html.match(/class="scanning-instrument-icon"/g)).toHaveLength(8);
    expect(html.match(/data-available="true"/g)).toHaveLength(8);
    expect(html.match(/class="field-row"/g)).toHaveLength(11);
    expect(html).toContain('<dt>IFCS couplé</dt><dd class="value-green" data-tone="green">ON</dd>');
    expect(html).toContain('<dt>Portes</dt><dd class="value-green" data-tone="green">CLOSED</dd>');
    expect(html).toContain('<dt>Verrouillage</dt><dd class="value-green" data-tone="green">LOCKED</dd>');
    for (const label of [
      "Vitesse : 120.0 m/s",
      "Altitude : 840 m",
      "Altitude radar : 835 m",
      "Vitesse verticale : -2.5 m/s",
      "Cap : 270 °",
      "Accélération : 1.2 g",
      "Accélération max : 4.2 g",
      "Mode maître : COMBAT",
    ]) {
      expect(html).toContain(`aria-label="${label}"`);
    }
    expect(html).not.toContain("page-header");
    expect(html).not.toContain("mini-curve");
    expect(html).not.toContain("panel-alerts");
  });

  it("conserve une mesure à zéro et grise les mesures absentes ou inconnues sans inventer de valeur", () => {
    const fields: Record<string, FieldReading> = {
      ...snapshot.fields,
      speed: scalarReading(0, "m/s"),
      master_mode: reading("UNKNOWN"),
    };
    for (const id of ["alt", "radar_alt", "vsi", "heading", "g_current", "g_max"]) {
      delete fields[id];
    }
    const html = renderScanning({ ...snapshot, fields });

    expect(html.match(/data-available="true"/g)).toHaveLength(1);
    expect(html.match(/data-available="false"/g)).toHaveLength(7);
    expect(html.match(/scanning-instrument scanning-instrument-unknown/g)).toHaveLength(7);
    expect(html).toContain('aria-label="Vitesse : 0.0 m/s"');
    expect(html).toContain('aria-label="Altitude : N/D"');
    expect(html).toContain('aria-label="Mode maître : N/D"');
    expect(html).not.toContain('aria-label="Altitude : 0');
  });
});

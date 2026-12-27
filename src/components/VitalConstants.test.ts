import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FieldReading } from "../types";
import { VitalConstants } from "./VitalConstants";
import { VitalGauge } from "./VitalGauge";

function ratioReading(ratio: number | null): FieldReading {
  const value = ratio === null ? null : Math.round(ratio * 100);
  return {
    label: "Test",
    long_label: null,
    kind: "gauge",
    text: value === null ? "" : `${value} %`,
    bare: value === null ? "" : String(value),
    unit: "%",
    value,
    max: 100,
    ratio,
    on: null,
    level: null,
  };
}

function powerReading(on: boolean | null): FieldReading {
  const text = on === null ? "" : on ? "ON" : "OFF";
  return {
    label: "Power",
    long_label: null,
    kind: "bool",
    text,
    bare: text,
    unit: null,
    value: null,
    max: null,
    ratio: null,
    on,
    level: null,
  };
}

function enumReading(text: string): FieldReading {
  return { ...powerReading(null), kind: "enum", text, bare: text };
}

const powerFields = {
  pwr_plants: powerReading(true),
  pwr_engines: powerReading(false),
  pwr_weapons: powerReading(true),
  pwr_coolers: powerReading(false),
  pwr_life_support: powerReading(true),
  pwr_gravity_gen: powerReading(false),
  pwr_sensors: powerReading(true),
  pwr_shields: powerReading(false),
  pwr_shield_emitters: powerReading(true),
};

const flightFields = {
  is_landed: { ...powerReading(false), text: "AIR", bare: "AIR" },
  gear: enumReading("RETRACTED"),
  vtol: enumReading("DEPLOYING"),
  transformation: enumReading("DEPLOYED"),
};

describe("constantes vitales", () => {
  it("affiche quatre jauges compactes avec les couleurs demandées", () => {
    const html = renderToStaticMarkup(
      createElement(VitalConstants, {
        snapshot: {
          fields: {
            health: ratioReading(0.95),
            oxygen: ratioReading(0.9),
            hunger: ratioReading(0.49),
            thirst: ratioReading(0.29),
          },
        },
      }),
    );

    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Constantes vitales"');
    expect(html.match(/gauge-compact/g)).toHaveLength(4);
    expect(html.match(/style="width:75px;height:75px"/g)).toHaveLength(4);
    expect(html).toContain("gauge gauge-green gauge-compact");
    expect(html).toContain("gauge gauge-blue gauge-compact");
    expect(html).toContain("gauge gauge-orange gauge-compact");
    expect(html).toContain("gauge gauge-red gauge-compact");
    for (const value of ["95 %", "90 %", "49 %", "29 %"]) {
      expect(html).toContain(`<strong>${value}</strong>`);
    }
  });

  it("remplace Faim et Soif par les états VehiclePowerState et VehicleFlightState dans Combat", () => {
    const html = renderToStaticMarkup(
      createElement(VitalConstants, {
        combat: true,
        snapshot: {
          fields: {
            hull: ratioReading(0.95),
            shields: ratioReading(0.9),
            hunger: ratioReading(0.49),
            thirst: ratioReading(0.29),
            ...powerFields,
            ...flightFields,
          },
        },
      }),
    );

    expect(html).toContain('aria-label="Intégrité du vaisseau et alimentation du véhicule"');
    expect(html).toContain('aria-label="Alimentation du véhicule"');
    expect(html.match(/gauge-compact/g)).toHaveLength(2);
    expect(html.match(/style="width:75px;height:75px"/g)).toHaveLength(2);
    expect(html.match(/class="vital-integrity-gauge"/g)).toHaveLength(2);
    expect(html.match(/data-ratio-level="blue"/g)).toHaveLength(1);
    expect(html.match(/data-ratio-level="yellow"/g)).toHaveLength(1);
    expect(html.match(/vehicle-power-state vehicle-power-/g)).toHaveLength(9);
    expect(html.match(/data-power-state="on"/g)).toHaveLength(5);
    expect(html.match(/data-power-state="off"/g)).toHaveLength(4);
    expect(html.match(/data-power-state="unknown"/g)).toBeNull();
    expect(html.match(/vehicle-flight-state vehicle-flight-/g)).toHaveLength(4);
    expect(html.match(/data-flight-state="off"/g)).toHaveLength(1);
    expect(html.match(/data-flight-state="known"/g)).toHaveLength(3);
    expect(html.match(/data-flight-level="green"/g)).toHaveLength(2);
    expect(html.match(/data-flight-level="yellow"/g)).toHaveLength(1);
    expect(html.match(/data-flight-level="gray"/g)).toHaveLength(1);
    expect(html).toContain("vehicle-flight-state vehicle-flight-green");
    expect(html).toContain("vehicle-flight-state vehicle-flight-yellow");
    expect(html).toContain("vehicle-flight-state vehicle-flight-gray");
    expect(html).toContain('aria-label="État de vol du véhicule"');
    expect(html).toContain('aria-label="Atterri : AIR"');
    expect(html).toContain('aria-label="Train d’atterrissage : RETRACTED"');
    expect(html).toContain('aria-label="VTOL : DEPLOYING"');
    expect(html).toContain('aria-label="Transformation : DEPLOYED"');
    expect(html).toContain('aria-label="Coque : 95 %"');
    expect(html).toContain('aria-label="Boucliers globaux : 90 %"');
    expect(html).toContain('aria-label="Centrale : ON"');
    expect(html).toContain('aria-label="Moteurs : OFF"');
    expect(html).toContain('aria-label="Émetteurs de boucliers : ON"');
    expect(html).not.toContain("Faim");
    expect(html).not.toContain("Soif");
    expect(html).not.toContain('aria-label="Santé');
    expect(html).not.toContain('aria-label="Oxygène');
    expect(html).not.toContain("gauge-orange");
    expect(html).not.toContain("gauge-red");
  });

  it("affiche les systèmes en N/D sans transformer une absence en OFF", () => {
    const html = renderToStaticMarkup(
      createElement(VitalConstants, { combat: true, snapshot: { fields: {} } }),
    );

    expect(html.match(/vehicle-power-state vehicle-power-/g)).toHaveLength(9);
    expect(html.match(/data-power-state="unknown"/g)).toHaveLength(9);
    expect(html.match(/data-power-state="off"/g)).toBeNull();
    expect(html.match(/data-power-state="on"/g)).toBeNull();
    expect(html.match(/vehicle-flight-state vehicle-flight-/g)).toHaveLength(4);
    expect(html.match(/data-flight-state="unknown"/g)).toHaveLength(4);
    expect(html.match(/data-flight-state="off"/g)).toBeNull();
    expect(html.match(/data-flight-state="known"/g)).toBeNull();
    expect(html.match(/data-flight-level="unknown"/g)).toHaveLength(4);
    expect(html.match(/data-flight-level="green"/g)).toBeNull();
    expect(html.match(/data-flight-level="yellow"/g)).toBeNull();
    expect(html.match(/data-flight-level="gray"/g)).toBeNull();
    expect(html).toContain('aria-label="Centrale : N/D"');
    expect(html).toContain('aria-label="Émetteurs de boucliers : N/D"');
    expect(html).toContain('aria-label="Atterri : N/D"');
    expect(html).toContain('aria-label="Transformation : N/D"');
  });

  it("conserve UNKNOWN pour un enum présent mais non spécifié", () => {
    const html = renderToStaticMarkup(
      createElement(VitalConstants, {
        combat: true,
        snapshot: { fields: { gear: enumReading("UNKNOWN") } },
      }),
    );

    expect(html).toContain('data-flight-field="gear" data-flight-state="unknown"');
    expect(html).toContain('data-flight-level="unknown"');
    expect(html).toContain('aria-label="Train d’atterrissage : UNKNOWN"');
    expect(html).toContain('aria-label="VTOL : N/D"');
  });

  it("affiche N/D en gris sans transformer une absence en zéro", () => {
    const html = renderToStaticMarkup(
      createElement(VitalConstants, { snapshot: { fields: {} } }),
    );

    expect(html.match(/gauge-unknown/g)).toHaveLength(4);
    expect(html).toContain('aria-label="Santé : N/D"');
    expect(html).not.toContain(">0 %</strong>");
  });

  it("conserve le rendu détaillé avec la même échelle de couleurs", () => {
    const html = renderToStaticMarkup(
      createElement(VitalGauge, { label: "Santé", reading: ratioReading(0.5) }),
    );

    expect(html).toContain("gauge gauge-blue");
    expect(html).not.toContain("gauge-compact");
    expect(html).toContain("<strong>50 %</strong>");
    expect(html).toContain("<span>50 %</span>");
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FieldReading } from "../types";
import { AlertStrip } from "./AlertStrip";

function reading(label: string, longLabel: string | null): FieldReading {
  return {
    label,
    long_label: longLabel,
    kind: "gauge",
    text: "",
    bare: "",
    unit: "%",
    value: null,
    max: null,
    ratio: null,
    on: null,
    level: null,
  };
}

describe("bandeau d’alertes", () => {
  it("affiche un état vide explicite sans alerte active", () => {
    const html = renderToStaticMarkup(
      createElement(AlertStrip, { snapshot: { alerts: [], fields: {} } }),
    );

    expect(html).toContain("alert-strip alert-strip-empty");
    expect(html).toContain('aria-label="Alertes : 0"');
    expect(html).toContain("Aucune alerte");
    expect(html).toContain(">0</strong>");
  });

  it("priorise les critiques et conserve toutes les alertes dans la grille horizontale", () => {
    const html = renderToStaticMarkup(
      createElement(AlertStrip, {
        snapshot: {
          fields: {
            thirst: reading("Soif", "Thirst"),
            shields: reading("Boucliers", null),
            health: reading("Santé", "Health"),
          },
          alerts: [
            { field_id: "thirst", level: "WARNING", ratio: 0.19 },
            { field_id: "shields", level: "CRITICAL", ratio: 0.1 },
            { field_id: "health", level: "WARNING", ratio: 0.2 },
          ],
        },
      }),
    );

    expect(html).toContain("alert-strip alert-strip-critical");
    expect(html).toContain("alert-strip-list");
    expect(html).toContain('aria-label="Alertes : 3"');
    expect(html).toContain(">3</strong>");
    expect(html.match(/alert-strip-item/g)).toHaveLength(3);
    expect(html).toContain("Boucliers");
    expect(html).toContain("10 %");
    expect(html).toContain("Thirst");
    expect(html).toContain("19 %");
    expect(html).toContain("Health");
    expect(html).toContain("20 %");
    expect(html.indexOf("Boucliers")).toBeLessThan(html.indexOf("Thirst"));
    expect(html.indexOf("Thirst")).toBeLessThan(html.indexOf("Health"));
  });
});

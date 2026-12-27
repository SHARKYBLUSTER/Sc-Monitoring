import { describe, expect, it } from "vitest";
import type { FieldReading } from "../types";
import {
  actorFieldLevel,
  informationLevel,
  type ActorFieldId,
  type ActorFieldLevel,
  type DangerLevel,
} from "./danger";

function reading(overrides: Partial<FieldReading> = {}): FieldReading {
  return {
    label: "Test",
    long_label: null,
    kind: "scalar",
    text: "",
    bare: "",
    unit: null,
    value: null,
    max: null,
    ratio: null,
    on: null,
    level: null,
    ...overrides,
  };
}

function numericLevel(fieldId: ActorFieldId, value: number | null): ActorFieldLevel {
  const text = value === null || !Number.isFinite(value) ? "N/D" : String(value);
  return actorFieldLevel(fieldId, reading({ value, text, bare: text }));
}

function expectNumericLevels(
  fieldId: ActorFieldId,
  cases: ReadonlyArray<readonly [number | null, DangerLevel]>,
): void {
  for (const [value, expected] of cases) {
    expect(numericLevel(fieldId, value), `${fieldId}=${String(value)}`).toBe(expected);
  }
}

describe("dangerosité des mesures corporelles", () => {
  it("fait progresser la température corporelle selon son écart à 36,5–37,5 °C", () => {
    expectNumericLevels("body_temp", [
      [36.5, "green"], [37.5, "green"],
      [36, "blue"], [38, "blue"],
      [35.9, "yellow"], [35.5, "yellow"], [38.1, "yellow"], [38.5, "yellow"],
      [35.4, "orange"], [34.5, "orange"], [38.6, "orange"], [39.5, "orange"],
      [34.4, "red"], [39.6, "red"],
      [-1, "unknown"], [null, "unknown"], [Number.NaN, "unknown"],
    ]);
  });

  it("classe la fréquence cardiaque dans des bandes basses et hautes", () => {
    expectNumericLevels("heart_rate", [
      [60, "green"], [100, "green"],
      [50, "blue"], [59, "blue"], [101, "blue"], [110, "blue"],
      [40, "yellow"], [49, "yellow"], [111, "yellow"], [120, "yellow"],
      [30, "orange"], [39, "orange"], [121, "orange"], [150, "orange"],
      [0, "red"], [29, "red"], [151, "red"],
      [-1, "unknown"], [null, "unknown"],
    ]);
  });

  it("applique vert, bleu, orange et rouge aux niveaux Drug level 0 à 3", () => {
    expectNumericLevels("intoxication", [
      [0, "green"], [1, "blue"], [2, "orange"], [3, "red"], [4, "red"],
      [1.5, "unknown"], [-1, "unknown"], [null, "unknown"],
    ]);
  });
});

describe("dangerosité des mesures environnementales", () => {
  it("reprend les seuils SDK de radiation", () => {
    expectNumericLevels("ambient_radiation", [
      [0, "green"], [0.299, "green"],
      [0.3, "blue"], [0.699, "blue"],
      [0.7, "orange"], [1.499, "orange"],
      [1.5, "red"],
      [-0.1, "unknown"], [null, "unknown"],
    ]);
  });

  it("classe la température externe dans les deux directions", () => {
    expectNumericLevels("ext_temp", [
      [-20, "green"], [40, "green"],
      [-30, "blue"], [-20.1, "blue"], [40.1, "blue"], [50, "blue"],
      [-40, "yellow"], [-30.1, "yellow"], [50.1, "yellow"], [60, "yellow"],
      [-60, "orange"], [-40.1, "orange"], [60.1, "orange"], [80, "orange"],
      [-60.1, "red"], [80.1, "red"],
    ]);
  });

  it("classe la pression en hPa", () => {
    expectNumericLevels("pressure", [
      [950, "green"], [1013, "green"], [1050, "green"],
      [800, "blue"], [949, "blue"], [1051, "blue"], [1100, "blue"],
      [600, "yellow"], [799, "yellow"], [1101, "yellow"], [1200, "yellow"],
      [400, "orange"], [599, "orange"], [1201, "orange"], [1400, "orange"],
      [399, "red"], [1401, "red"], [-1, "unknown"],
    ]);
  });

  it("classe la gravité et la densité atmosphérique", () => {
    expectNumericLevels("gravity", [
      [0.8, "green"], [1, "green"], [1.2, "green"],
      [0.5, "blue"], [0.79, "blue"], [1.21, "blue"], [1.5, "blue"],
      [0.2, "yellow"], [0.49, "yellow"], [1.51, "yellow"], [2, "yellow"],
      [0, "orange"], [0.19, "orange"], [2.01, "orange"], [4, "orange"],
      [4.01, "red"], [-0.1, "unknown"],
    ]);
    expectNumericLevels("atmo_density", [
      [0.8, "green"], [1.225, "green"], [1.4, "green"],
      [0.5, "blue"], [0.79, "blue"], [1.41, "blue"], [1.8, "blue"],
      [0.2, "yellow"], [0.49, "yellow"], [1.81, "yellow"], [2.5, "yellow"],
      [0.05, "orange"], [0.19, "orange"], [2.51, "orange"], [3.5, "orange"],
      [0, "red"], [0.04, "red"], [3.51, "red"], [-0.1, "unknown"],
    ]);
  });

  it("met toute atmosphère non safe en rouge et conserve N/D en gris", () => {
    expect(actorFieldLevel("breathable", reading({ kind: "bool", on: true, text: "BREATHABLE" }))).toBe("green");
    expect(actorFieldLevel("breathable", reading({ kind: "bool", on: false, text: "HAZARDOUS" }))).toBe("red");
    expect(actorFieldLevel("breathable", reading({ kind: "enum", text: "SAFE" }))).toBe("green");
    expect(actorFieldLevel("breathable", reading({ kind: "enum", text: "HAZARDOUS" }))).toBe("red");
    for (const missing of ["N/D", "N/A", "N - D", " - - - "]) {
      expect(actorFieldLevel("breathable", reading({ text: missing }))).toBe("unknown");
    }
    expect(actorFieldLevel("breathable", undefined)).toBe("unknown");
  });
});

describe("dangerosité de la position et de la juridiction", () => {
  it("met Ungoverned en rouge et les juridictions connues en vert", () => {
    expect(actorFieldLevel("jurisdiction", reading({ kind: "enum", text: "Ungoverned" }))).toBe("red");
    expect(actorFieldLevel("jurisdiction", reading({ kind: "enum", text: "un governed" }))).toBe("red");
    expect(actorFieldLevel("jurisdiction", reading({ kind: "enum", text: "UEE" }))).toBe("green");
    for (const missing of ["---", "N/A", "N - D"]) {
      expect(actorFieldLevel("jurisdiction", reading({ kind: "enum", text: missing }))).toBe("unknown");
    }
  });

  it("met OPEN en rouge et ARMISTICE en vert", () => {
    expect(actorFieldLevel("armistice_zone", reading({ kind: "bool", on: false, text: "OPEN" }))).toBe("red");
    expect(actorFieldLevel("armistice_zone", reading({ kind: "bool", on: true, text: "ARMISTICE" }))).toBe("green");
    expect(actorFieldLevel("armistice_zone", reading({ kind: "enum", text: "OPEN" }))).toBe("red");
    expect(actorFieldLevel("armistice_zone", reading({ kind: "enum", text: "ARMISTICE" }))).toBe("green");
    expect(actorFieldLevel("armistice_zone", reading({ text: "N/D" }))).toBe("unknown");
  });

  it("applique les cinq couleurs CrimeStat demandées", () => {
    expectNumericLevels("crime_stat", [
      [0, "green"], [1, "blue"], [2, "yellow"], [3, "orange"], [4, "red"], [9, "red"],
      [1.5, "unknown"], [-1, "unknown"], [null, "unknown"],
    ]);
  });

  it("laisse les informations de position neutres et les absences grises", () => {
    expect(informationLevel("On foot")).toBe("neutral");
    for (const missing of ["N/D", "N/A", "N - D", " - - - "]) {
      expect(informationLevel(missing)).toBe("unknown");
    }
    expect(informationLevel(null)).toBe("unknown");
    expect(actorFieldLevel("location", reading({ kind: "enum", text: "Nyx System" }))).toBe("neutral");
    expect(actorFieldLevel("location_system", undefined)).toBe("unknown");
  });
});

import { describe, expect, it } from "vitest";
import type { FieldReading } from "../types";
import {
  clamp01,
  formatAge,
  formatRatio,
  formatReading,
  humanizeEnum,
} from "./format";

const reading: FieldReading = {
  label: "Test",
  long_label: null,
  kind: "scalar",
  text: "12 m/s",
  bare: "12",
  unit: "m/s",
  value: 12,
  max: null,
  ratio: null,
  on: null,
  level: null,
};

describe("formatage telemetry", () => {
  it("ne transforme pas une donnée absente en zéro", () => {
    expect(formatReading(undefined)).toBe("N/D");
    expect(formatReading({ ...reading, text: "", bare: "", value: null })).toBe("N/D");
    expect(formatRatio(null)).toBe("N/D");
  });

  it("conserve le texte et les sentinelles du catalogue", () => {
    expect(formatReading(reading)).toBe("12 m/s");
    expect(formatReading({ ...reading, text: "N/A", bare: "N/A", value: null })).toBe("N/A");
    expect(formatReading({ ...reading, text: "", bare: "", on: false })).toBe("Non");
  });

  it("formate les ratios sans modifier leur valeur brute", () => {
    expect(formatRatio(0.256)).toBe("26 %");
    expect(formatRatio(Number.NaN)).toBe("N/D");
    expect(clamp01(-0.2)).toBe(0);
    expect(clamp01(1.2)).toBe(1);
  });

  it("formate l’âge et les énumérations", () => {
    expect(formatAge(50)).toBe("à l’instant");
    expect(formatAge(1500)).toBe("il y a 1.5 s");
    expect(formatAge(null)).toBe("N/D");
    expect(humanizeEnum("quantum_navigation")).toBe("Quantum navigation");
    expect(humanizeEnum(null)).toBe("N/D");
  });
});

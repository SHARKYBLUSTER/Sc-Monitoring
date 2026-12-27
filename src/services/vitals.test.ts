import { describe, expect, it } from "vitest";
import { vitalLevel } from "./vitals";

describe("niveaux des constantes vitales", () => {
  it("respecte les bornes vertes, bleues, orange et rouges", () => {
    const cases = [
      [1, "green"],
      [0.91, "green"],
      [0.9, "blue"],
      [0.5, "blue"],
      [0.49, "orange"],
      [0.3, "orange"],
      [0.29, "red"],
      [0, "red"],
    ] as const;

    for (const [ratio, expected] of cases) expect(vitalLevel(ratio)).toBe(expected);
  });

  it("utilise le pourcentage arrondi affiché et neutralise les valeurs invalides", () => {
    expect(vitalLevel(0.909)).toBe("green");
    expect(vitalLevel(0.499)).toBe("blue");
    expect(vitalLevel(0.299)).toBe("orange");
    expect(vitalLevel(null)).toBe("unknown");
    expect(vitalLevel(undefined)).toBe("unknown");
    expect(vitalLevel(Number.NaN)).toBe("unknown");
    expect(vitalLevel(Number.POSITIVE_INFINITY)).toBe("unknown");
  });
});

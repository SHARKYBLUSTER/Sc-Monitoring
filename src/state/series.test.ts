import { describe, expect, it } from "vitest";
import {
  appendPoint,
  readingPointValue,
  sequenceRegressed,
  SERIES_MAX_POINTS,
  type SeriesPoint,
} from "./series";
import type { FieldReading } from "../types";

describe("séries volatiles", () => {
  it("limite chaque série à 180 points", () => {
    let points: SeriesPoint[] = [];
    for (let index = 0; index < 200; index += 1) {
      points = appendPoint(points, { t: index * 100, value: index }, 19_900);
    }
    expect(points).toHaveLength(SERIES_MAX_POINTS);
    expect(points[0].t).toBe(2_000);
    expect(points.at(-1)?.value).toBe(199);
  });

  it("supprime les points de plus de 30 secondes", () => {
    const points = appendPoint(
      [{ t: 0, value: 1 }, { t: 10_000, value: 2 }, { t: 40_000, value: 3 }],
      { t: 50_000, value: 4 },
      50_000,
    );
    expect(points.map((point) => point.t)).toEqual([40_000, 50_000]);
  });

  it("ignore les valeurs non finies", () => {
    const points = [{ t: 1, value: 1 }];
    expect(appendPoint(points, { t: 2, value: Number.NaN })).toBe(points);
    expect(appendPoint(points, { t: Number.NaN, value: 2 })).toBe(points);
  });

  it("détecte une régression de séquence", () => {
    expect(sequenceRegressed(100, 99)).toBe(true);
    expect(sequenceRegressed(100, 100)).toBe(false);
    expect(sequenceRegressed(100, 101)).toBe(false);
    expect(sequenceRegressed(null, 1)).toBe(false);
  });

  it("utilise le ratio brut pour les jauges et la valeur pour les scalaires", () => {
    const reading = { ratio: 0.25, value: 25 } as FieldReading;
    expect(readingPointValue(reading, "ratio")).toBe(0.25);
    expect(readingPointValue(reading, "value")).toBe(25);
    expect(readingPointValue(undefined, "ratio")).toBeNull();
  });
});

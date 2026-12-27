import { describe, expect, it } from "vitest";
import { makeSnapshot } from "../test-utils/snapshot";
import {
  freshnessAt,
  freshnessTimerDelay,
  STALE_AFTER_MS,
  withFreshnessAt,
} from "./freshness";

const fresh = {
  connection: "CONNECTED",
  freshness: "FRESH",
  frame_sequence: 1,
  last_progress_unix_ms: 1_000,
} as const;

describe("fraîcheur applicative", () => {
  it("bascule à STALE exactement à l’échéance de cinq secondes", () => {
    expect(STALE_AFTER_MS).toBe(5_000);
    expect(freshnessAt(fresh, 5_999)).toBe("FRESH");
    expect(freshnessAt(fresh, 6_000)).toBe("STALE");
  });

  it("ignore frame_age_ms et conserve l’échéance de progression", () => {
    const first = makeSnapshot({ last_progress_unix_ms: 1_000, frame_age_ms: 4_000 });
    const repeated = makeSnapshot({ last_progress_unix_ms: 1_000, frame_age_ms: 0 });
    expect(withFreshnessAt(first, 6_000).freshness).toBe("STALE");
    expect(withFreshnessAt(repeated, 6_000).freshness).toBe("STALE");
    expect(repeated.last_progress_unix_ms).toBe(1_000);
  });

  it("conserve UNKNOWN sans connexion, séquence ou horodatage de progression", () => {
    expect(freshnessAt({ ...fresh, connection: "OFFLINE" }, 1_000)).toBe("UNKNOWN");
    expect(freshnessAt({ ...fresh, frame_sequence: null }, 1_000)).toBe("UNKNOWN");
    expect(freshnessAt({ ...fresh, last_progress_unix_ms: null }, 1_000)).toBe("UNKNOWN");
  });

  it("ne repasse jamais de STALE à FRESH sans nouvelle progression", () => {
    expect(freshnessAt({ ...fresh, freshness: "STALE" }, 1_000)).toBe("STALE");
  });

  it("programme le minuteur sur la progression et non sur le polling", () => {
    expect(freshnessTimerDelay(fresh, 1_000)).toBe(5_000);
    expect(freshnessTimerDelay(fresh, 5_900)).toBe(100);
    expect(freshnessTimerDelay({ ...fresh, freshness: "STALE" }, 1_000)).toBeNull();
  });

  it("met à jour le snapshot sans le recréer si la fraîcheur est inchangée", () => {
    const snapshot = makeSnapshot({ last_progress_unix_ms: 1_000 });
    expect(withFreshnessAt(snapshot, 1_000)).toBe(snapshot);
    const stale = withFreshnessAt(snapshot, 6_000);
    expect(stale).not.toBe(snapshot);
    expect(stale.freshness).toBe("STALE");
    expect(stale.frame_sequence).toBe(snapshot.frame_sequence);
  });
});

import type { Freshness, MonitoringSnapshot } from "../types";

export const STALE_AFTER_MS = 5_000;

type FreshnessSnapshot = Pick<
  MonitoringSnapshot,
  "connection" | "freshness" | "frame_sequence" | "last_progress_unix_ms"
>;

export function freshnessAt(snapshot: FreshnessSnapshot, now: number): Freshness {
  if (
    snapshot.connection !== "CONNECTED"
    || snapshot.frame_sequence === null
    || snapshot.last_progress_unix_ms == null
  ) {
    return "UNKNOWN";
  }
  if (snapshot.freshness === "STALE") return "STALE";
  return now - snapshot.last_progress_unix_ms >= STALE_AFTER_MS ? "STALE" : "FRESH";
}

export function withFreshnessAt(
  snapshot: MonitoringSnapshot,
  now: number,
): MonitoringSnapshot {
  const freshness = freshnessAt(snapshot, now);
  return freshness === snapshot.freshness ? snapshot : { ...snapshot, freshness };
}

export function freshnessTimerDelay(snapshot: FreshnessSnapshot, now: number): number | null {
  if (
    snapshot.freshness !== "FRESH"
    || snapshot.connection !== "CONNECTED"
    || snapshot.frame_sequence === null
    || snapshot.last_progress_unix_ms == null
  ) {
    return null;
  }
  const deadline = snapshot.last_progress_unix_ms + STALE_AFTER_MS;
  return Math.max(0, deadline - now);
}

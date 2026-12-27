import type { ContextSnapshot, MonitoringSnapshot } from "../types";

export function makeContext(
  overrides: Partial<ContextSnapshot> = {},
): ContextSnapshot {
  return {
    kind: "COMBAT",
    raw_kind: "COMBAT",
    locomotion: "seated",
    crew_role: "pilot",
    operator_mode: "combat",
    seat_name: "Pilote",
    player_name: "",
    vehicle_name: "Vaisseau de test",
    vehicle_type: "spaceship",
    menu_open: false,
    ...overrides,
  };
}

export function makeSnapshot(
  overrides: Partial<MonitoringSnapshot> = {},
): MonitoringSnapshot {
  return {
    snapshot_version: 2,
    sdk_schema: "sc.game.telemetry.v1",
    sdk_tag: "sc-5.0.4",
    snapshot_created_unix_ms: 1_000,
    connection: "CONNECTED",
    connection_detail: null,
    freshness: "FRESH",
    frame_sequence: 1,
    frame_age_ms: 0,
    last_progress_unix_ms: 1_000,
    context: makeContext(),
    fields: {},
    weapons: null,
    tracked_contract: null,
    alerts: [],
    ...overrides,
  };
}

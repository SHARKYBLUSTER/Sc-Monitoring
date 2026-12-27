import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

function matches(block: string, pattern: RegExp): string[] {
  return Array.from(block.matchAll(pattern), (match) => match[1]);
}

const fixture = JSON.parse(readProjectFile("tests/fixtures/monitoring-snapshot.json"));

describe("contrats Rust / TypeScript", () => {
  it("conserve la forme du snapshot partagé et sa version", () => {
    expect(Object.keys(fixture).sort()).toEqual([
      "snapshot_version",
      "sdk_schema",
      "sdk_tag",
      "snapshot_created_unix_ms",
      "connection",
      "connection_detail",
      "freshness",
      "frame_sequence",
      "frame_age_ms",
      "last_progress_unix_ms",
      "context",
      "fields",
      "weapons",
      "tracked_contract",
      "alerts",
    ].sort());
    expect(Object.keys(fixture.context).sort()).toEqual([
      "kind",
      "raw_kind",
      "locomotion",
      "crew_role",
      "operator_mode",
      "seat_name",
      "player_name",
      "vehicle_name",
      "vehicle_type",
      "menu_open",
    ].sort());
    expect(fixture).toMatchObject({
      connection: "OFFLINE",
      freshness: "UNKNOWN",
      frame_sequence: null,
      last_progress_unix_ms: null,
      fields: {},
      weapons: null,
      tracked_contract: null,
      alerts: [],
    });

    const rust = readProjectFile("src-tauri/src/snapshot.rs");
    const version = rust.match(/SNAPSHOT_VERSION:\s*u32\s*=\s*(\d+)/)?.[1];
    expect(fixture.snapshot_version).toBe(Number(version));
  });

  it("expose exactement les mêmes commandes IPC dans Rust et dans api.ts", () => {
    const main = readProjectFile("src-tauri/src/main.rs");
    const handler = main.match(/tauri::generate_handler!\[([\s\S]*?)\]/)?.[1] ?? "";
    const rustCommands = matches(handler, /^\s*([a-z][a-z0-9_]*),?\s*$/gm);
    const api = readProjectFile("src/services/api.ts");
    const tsCommands = matches(api, /invoke<[^>]+>\("([^"]+)"/g);

    expect(rustCommands).toHaveLength(28);
    expect([...tsCommands].sort()).toEqual([...rustCommands].sort());
  });

  it("conserve le même ordre de destinations dans le menu React et le tray Rust", () => {
    const navigation = readProjectFile("src/state/navigation.ts");
    const navigationBlock = navigation.match(/export const NAVIGATION[^=]*=\s*\[([\s\S]*?)\];/)?.[1] ?? "";
    const tsIds = matches(navigationBlock, /id:\s*"([^"]+)"/g);
    const windows = readProjectFile("src-tauri/src/windows.rs");
    const viewsBlock = windows.match(/const VIEW_ITEMS[^=]*=\s*&\[([\s\S]*?)\];/)?.[1] ?? "";
    const rustIds = matches(viewsBlock, /\(\s*"([^"]+)"\s*,\s*"[^"]*"\s*\)/g);

    expect(tsIds).toEqual(["auto", "status", "actor", "quantum", "pilot", "combat", "settings"]);
    expect(rustIds).toEqual(tsIds);
  });

  it("garde l'allowlist des vues vocales alignée sur la navigation", () => {
    const navigation = readProjectFile("src/state/navigation.ts");
    const navigationBlock = navigation.match(/export const NAVIGATION[^=]*=\s*\[([\s\S]*?)\];/)?.[1] ?? "";
    const tsIds = matches(navigationBlock, /id:\s*"([^"]+)"/g).filter((id) => id !== "auto");
    const commands = readProjectFile("src-tauri/src/commands.rs");
    const viewsBlock = commands.match(/pub const VIEW_IDS[^=]*=\s*&\[([\s\S]*?)\];/)?.[1] ?? "";
    const rustIds = matches(viewsBlock, /\(\s*"([^"]+)"\s*,\s*"[^"]*"\s*\)/g);

    expect(rustIds).toEqual(tsIds);
    expect(rustIds).toEqual(["status", "actor", "quantum", "pilot", "combat", "settings"]);
  });

  it("garde le même seuil STALE dans le backend et le frontend", () => {
    const state = readProjectFile("src-tauri/src/state.rs");
    const seconds = Number(state.match(/STALE_AFTER[^=]*=\s*Duration::from_secs\((\d+)\)/)?.[1]);
    const freshness = readProjectFile("src/state/freshness.ts");
    const milliseconds = Number(freshness.match(/STALE_AFTER_MS\s*=\s*([\d_]+)/)?.[1].replace(/_/g, ""));
    expect(milliseconds).toBe(seconds * 1_000);
  });

  it("déclare les sélecteurs CSS qui grisent toutes les données périmées", () => {
    const styles = readProjectFile("src/styles.css");
    expect(styles).toContain('.app-header[data-stale="true"] .vital-constants');
    expect(styles).toContain('.app-body[data-stale="true"] .workspace');
    expect(styles).toContain('.app-footer[data-stale="true"] .alert-strip');
    expect(styles).toMatch(/filter:\s*grayscale\(1\);\s*opacity:\s*0\.55;/);
  });
});

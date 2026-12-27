import { describe, expect, it } from "vitest";
import { api, isMock } from "./api";
import { DEFAULT_SETTINGS } from "./defaults";

describe("API de démonstration", () => {
  it("est explicitement isolée hors Tauri", () => {
    expect(isMock).toBe(true);
  });

  it("conserve le solde UEC et le handle demandé sans secret", async () => {
    const snapshot = await api.getSnapshot();
    const serialized = JSON.stringify(snapshot);
    expect(snapshot.sdk_tag).toBe("sc-5.0.4");
    expect(snapshot.fields.uec?.value).toBe(42);
    expect(snapshot.fields.uec?.text).toBe("42 aUEC");
    expect(snapshot.context.player_name).toBe("Aurora MR");
    expect(snapshot.fields.player_name).toBeUndefined();
    expect(serialized).not.toContain("passphrase");
  });

  it("expose les neuf états booléens de VehiclePowerState", async () => {
    await api.connect();
    const snapshot = await api.getSnapshot();
    const ids = [
      "pwr_plants",
      "pwr_engines",
      "pwr_weapons",
      "pwr_coolers",
      "pwr_life_support",
      "pwr_gravity_gen",
      "pwr_sensors",
      "pwr_shields",
      "pwr_shield_emitters",
    ] as const;

    for (const id of ids) {
      expect(snapshot.fields[id]?.kind).toBe("bool");
      expect(typeof snapshot.fields[id]?.on).toBe("boolean");
      expect(snapshot.fields[id]?.ratio).toBeNull();
    }
    expect(new Set(ids.map((id) => snapshot.fields[id]?.on)).size).toBe(2);
  });

  it("expose les quatre états de VehicleFlightState avec leurs types SDK", async () => {
    await api.connect();
    const snapshot = await api.getSnapshot();

    expect(snapshot.fields.is_landed?.kind).toBe("bool");
    expect(snapshot.fields.is_landed?.on).toBe(false);
    expect(snapshot.fields.is_landed?.text).toBe("AIR");
    const expected = { gear: "DEPLOYED", vtol: "DEPLOYING", transformation: "RETRACTED" } as const;
    for (const id of ["gear", "vtol", "transformation"] as const) {
      expect(snapshot.fields[id]?.kind).toBe("enum");
      expect(snapshot.fields[id]?.text).toBe(expected[id]);
      expect(snapshot.fields[id]?.on).toBeNull();
    }
  });

  it("expose les énumérations des portes et les quatre états du boost", async () => {
    await api.connect();
    const snapshot = await api.getSnapshot();

    expect(snapshot.fields.doors_open?.kind).toBe("enum");
    expect(snapshot.fields.doors_open?.text).toBe("CLOSED");
    expect(snapshot.fields.doors_lock?.kind).toBe("enum");
    expect(snapshot.fields.doors_lock?.text).toBe("LOCKED");
    expect(snapshot.fields.boost_reserves?.ratio).toBe(1);
    expect(snapshot.fields.boost_output?.ratio).toBe(0);
    expect(snapshot.fields.boost_engaged?.on).toBe(false);
    expect(snapshot.fields.boost_engaged?.text).toBe("OFF");
    expect(snapshot.fields.boost_critical?.on).toBe(false);
    expect(snapshot.fields.boost_critical?.text).toBe("NO");
  });

  it("laisse le handle vide lorsque la liaison est coupée", async () => {
    await api.disconnect();
    try {
      const snapshot = await api.getSnapshot();
      expect(snapshot.context.player_name).toBe("");
    } finally {
      await api.connect();
    }
  });

  it("signale que les actions Windows sont indisponibles dans le mock", async () => {
    await expect(api.toggleFullscreen()).rejects.toThrow("Tauri");
    await expect(api.quit()).rejects.toThrow("Tauri");
  });

  it("garde le plein écran optionnel et des zones utiles physiquement cohérentes", async () => {
    expect(DEFAULT_SETTINGS.start_fullscreen).toBe(false);
    const monitors = await api.getMonitors();
    expect(monitors.length).toBeGreaterThanOrEqual(3);
    for (const monitor of monitors) {
      expect(monitor.work_width).toBeGreaterThan(0);
      expect(monitor.work_height).toBeGreaterThan(0);
      expect(monitor.work_width).toBeLessThanOrEqual(monitor.width);
      expect(monitor.work_height).toBeLessThanOrEqual(monitor.height);
    }
  });
});

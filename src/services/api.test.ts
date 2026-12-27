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

  it("simule la chaîne vocale sans audio réel ni clé API", async () => {
    expect(DEFAULT_SETTINGS.stt_model).toBe("voxtral-mini-transcribe-3");
    expect(DEFAULT_SETTINGS.llm_model).toBe("ministral-8b-latest");
    expect(DEFAULT_SETTINGS.tts_model).toBe("voxtral-mini-tts-3-0");
    expect(DEFAULT_SETTINGS.tts_voice_id).toBe("voice_592");
    expect(DEFAULT_SETTINGS.voice_tts_feedback).toBe(false);
    expect(DEFAULT_SETTINGS.voice_confidence_threshold).toBe(0.7);

    await expect(api.getMistralCredentialState()).resolves.toEqual({ configured: false });
    await expect(api.setMistralApiKey("secret")).rejects.toThrow("Tauri");
    await expect(api.testMistralApiKey()).rejects.toThrow("Tauri");

    await api.startVoiceCapture();
    const transcription = await api.stopVoiceCapture();
    expect(transcription.ok).toBe(true);
    expect(transcription.text).toContain("Transcription simulée");
    expect(transcription.text).not.toContain("secret");
    expect(transcription.command).toBeNull();

    const audio = await api.speakText("Bonjour");
    expect(audio.device).toBe("Casque simulé");
    expect(audio.duration_ms).toBeGreaterThan(0);
    expect(audio.mime).toBe("audio/wav");

    const devices = await api.getAudioDevices();
    expect(devices.inputs.length).toBeGreaterThan(0);
    expect(devices.outputs.length).toBeGreaterThan(0);

    const mic = await api.testMicrophone();
    expect(mic.peak).toBeGreaterThan(0);
    expect(mic.device).toContain("Micro simulé");

    const joysticks = await api.getJoysticks();
    expect(joysticks).toContain("Manette simulée (mode navigateur)");
    await expect(api.captureNextHotkey()).resolves.toBe("Ctrl+Shift+V");
    await expect(api.captureNextJoystickButton()).resolves.toBe(
      "Manette simulée (mode navigateur)|0",
    );
    const pttStatus = await api.getPttStatus();
    expect(pttStatus.keyboard_hook).toBe("actif");
    expect(pttStatus.keyboard_error).toBeNull();

    const models = await api.getMistralModels();
    expect(models.stt).toContain("voxtral-mini-transcribe-3");
    expect(models.llm).toContain("ministral-8b-latest");
    expect(models.tts).toContain("voxtral-mini-tts-3-0");

    const voices = await api.getMistralVoices();
    expect(voices.length).toBeGreaterThan(0);
    expect(voices.map((voice) => voice.id)).toContain("voice_592");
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

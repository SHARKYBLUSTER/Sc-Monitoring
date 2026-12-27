import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isNavigation, type Navigation } from "../state/navigation";
import type {
  AppApi,
  AudioDevices,
  CredentialState,
  MicTestResult,
  MistralModels,
  MonitorInfo,
  MonitoringSnapshot,
  PttStatus,
  Settings,
  SpeechAudio,
  TtsVoice,
  VoiceResultPayload,
} from "../types";
import { mockApi } from "./mockApi";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export const isMock = typeof window === "undefined" || !("__TAURI_INTERNALS__" in window);

const tauriApi: AppApi = {
  getSnapshot: () => invoke<MonitoringSnapshot>("get_snapshot"),
  getSettings: () => invoke<Settings>("get_settings"),
  saveSettings: (settings) => invoke<Settings>("save_settings", { settings }),
  getMonitors: () => invoke<MonitorInfo[]>("get_monitors"),
  placeWindow: (monitorId) => invoke<void>("place_window", { monitorId }),
  getCredentialState: () => invoke<CredentialState>("get_credential_state"),
  setPassphrase: (passphrase) => invoke<void>("set_passphrase", { passphrase }),
  clearPassphrase: () => invoke<void>("clear_passphrase"),
  testSavedPassphrase: () => invoke<void>("test_saved_passphrase"),
  connect: () => invoke<void>("connect"),
  disconnect: () => invoke<void>("disconnect"),
  toggleFullscreen: () => invoke<void>("toggle_fullscreen"),
  quit: () => invoke<void>("quit_app"),
  getMistralCredentialState: () => invoke<CredentialState>("get_mistral_credential_state"),
  setMistralApiKey: (apiKey) => invoke<void>("set_mistral_api_key", { apiKey }),
  clearMistralApiKey: () => invoke<void>("clear_mistral_api_key"),
  testMistralApiKey: (apiKey) =>
    invoke<void>("test_mistral_api_key", apiKey ? { apiKey } : {}),
  startVoiceCapture: () => invoke<void>("start_voice_capture"),
  stopVoiceCapture: () => invoke<VoiceResultPayload>("stop_voice_capture"),
  speakText: (text) => invoke<SpeechAudio>("speak_text", { text }),
  getAudioDevices: () => invoke<AudioDevices>("get_audio_devices"),
  testMicrophone: () => invoke<MicTestResult>("test_microphone"),
  getJoysticks: () => invoke<string[]>("get_joysticks"),
  captureNextHotkey: () => invoke<string>("capture_next_hotkey"),
  captureNextJoystickButton: () => invoke<string>("capture_next_joystick_button"),
  getPttStatus: () => invoke<PttStatus>("get_ptt_status"),
  getMistralModels: () => invoke<MistralModels>("get_mistral_models"),
  getMistralVoices: () => invoke<TtsVoice[]>("get_mistral_voices"),
};

export const api: AppApi = isMock ? mockApi : tauriApi;

export function onViewRequested(handler: (view: Navigation) => void): Promise<() => void> {
  if (isMock) return Promise.resolve(() => undefined);
  return listen<unknown>("view-requested", (event) => {
    if (isNavigation(event.payload)) handler(event.payload);
  });
}

/** Résultat d'une commande vocale déclenchée par le push-to-talk global. */
export function onVoiceResult(handler: (payload: VoiceResultPayload) => void): Promise<() => void> {
  if (isMock) return Promise.resolve(() => undefined);
  return listen<VoiceResultPayload>("voice-result", (event) => handler(event.payload));
}

/** État de capture du push-to-talk global (vrai pendant l'écoute). */
export function onVoiceCapturing(handler: (capturing: boolean) => void): Promise<() => void> {
  if (isMock) return Promise.resolve(() => undefined);
  return listen<boolean>("voice-capturing", (event) => handler(event.payload));
}

export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "Commande indisponible";
}

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isNavigation, type Navigation } from "../state/navigation";
import type {
  AppApi,
  CredentialState,
  MonitorInfo,
  MonitoringSnapshot,
  Settings,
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
};

export const api: AppApi = isMock ? mockApi : tauriApi;

export function onViewRequested(handler: (view: Navigation) => void): Promise<() => void> {
  if (isMock) return Promise.resolve(() => undefined);
  return listen<unknown>("view-requested", (event) => {
    if (isNavigation(event.payload)) handler(event.payload);
  });
}

export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "Commande indisponible";
}

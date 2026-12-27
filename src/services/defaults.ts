import type { Settings } from "../types";

export const DEFAULT_SETTINGS: Settings = {
  polling_hz: 5,
  auto_connect: true,
  start_minimized: false,
  start_fullscreen: false,
  minimize_to_tray: true,
  reconnect: true,
  alert_warning_ratio: 0.25,
  alert_critical_ratio: 0.1,
  alert_hold_seconds: 1,
  selected_monitor: null,
  window_x: null,
  window_y: null,
  window_width: 1280,
  window_height: 760,
};

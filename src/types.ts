export const CONTEXTS = [
  "FRONT_END",
  "LOADING",
  "ON_FOOT",
  "EVA",
  "QUANTUM",
  "PILOT",
  "COMBAT",
  "TURRET",
  "GUNNER",
  "CREW",
  "UNKNOWN",
] as const;

export type Context = (typeof CONTEXTS)[number];
export type ConnectionStatus =
  | "OFFLINE"
  | "CONNECTING"
  | "CONNECTED"
  | "AUTH_REQUIRED"
  | "ERROR";
export type Freshness = "FRESH" | "STALE" | "UNKNOWN";
export type AlertLevel = "NOMINAL" | "WARNING" | "CRITICAL";
export type VitalLevel = "green" | "blue" | "orange" | "red" | "unknown";
export type GaugeColor = "nominal" | "warning" | "critical" | "yellow" | VitalLevel;

export interface ContextSnapshot {
  kind: Context;
  raw_kind: Context;
  locomotion: string | null;
  crew_role: string | null;
  operator_mode: string | null;
  seat_name: string | null;
  player_name: string;
  vehicle_name: string | null;
  vehicle_type: string | null;
  menu_open: boolean;
}

export interface FieldReading {
  label: string;
  long_label: string | null;
  kind: "scalar" | "ratio01" | "gauge" | "enum" | "bool" | "count";
  text: string;
  bare: string;
  unit: string | null;
  value: number | null;
  max: number | null;
  ratio: number | null;
  on: boolean | null;
  level: "critical" | "danger" | "warning" | null;
}

export interface WeaponSnapshot {
  name: string;
  powered: boolean;
  ready_to_fire: boolean;
  in_preset: boolean;
}

export interface CountermeasureSnapshot {
  kind: string;
  amount: number;
}

export interface WeaponsSnapshot {
  preset_index: number;
  preset_name: string;
  weapons: WeaponSnapshot[];
  countermeasures: CountermeasureSnapshot[];
}

export interface ContractSnapshot {
  revision: number;
  title: string | null;
  objective: string | null;
  objectives_completed: number | null;
  objectives_total: number | null;
  pending: boolean;
}

export interface AlertSnapshot {
  field_id: string;
  level: AlertLevel;
  ratio: number | null;
}

export interface MonitoringSnapshot {
  snapshot_version: number;
  sdk_schema: string;
  sdk_tag: string;
  snapshot_created_unix_ms: number;
  connection: ConnectionStatus;
  connection_detail: string | null;
  freshness: Freshness;
  frame_sequence: number | null;
  frame_age_ms: number | null;
  last_progress_unix_ms: number | null;
  context: ContextSnapshot;
  fields: Record<string, FieldReading>;
  weapons: WeaponsSnapshot | null;
  tracked_contract: ContractSnapshot | null;
  alerts: AlertSnapshot[];
}

export interface Settings {
  polling_hz: 2 | 5 | 10;
  auto_connect: boolean;
  start_minimized: boolean;
  start_fullscreen: boolean;
  minimize_to_tray: boolean;
  reconnect: boolean;
  alert_warning_ratio: number;
  alert_critical_ratio: number;
  alert_hold_seconds: number;
  selected_monitor: string | null;
  window_x: number | null;
  window_y: number | null;
  window_width: number;
  window_height: number;
}

export interface MonitorInfo {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  work_x: number;
  work_y: number;
  work_width: number;
  work_height: number;
  scale_factor: number;
  is_primary: boolean;
}

export interface CredentialState {
  configured: boolean;
}

export interface AppApi {
  getSnapshot(): Promise<MonitoringSnapshot>;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<Settings>;
  getMonitors(): Promise<MonitorInfo[]>;
  placeWindow(monitorId: string): Promise<void>;
  getCredentialState(): Promise<CredentialState>;
  setPassphrase(passphrase: string): Promise<void>;
  clearPassphrase(): Promise<void>;
  testSavedPassphrase(): Promise<void>;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  toggleFullscreen(): Promise<void>;
  quit(): Promise<void>;
}

export type ViewId =
  | "status"
  | "actor"
  | "quantum"
  | "pilot"
  | "combat"
  | "settings";

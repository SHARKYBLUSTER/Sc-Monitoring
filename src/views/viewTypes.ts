import type { MonitoringSnapshot, Settings } from "../types";

export interface TelemetryViewProps {
  snapshot: MonitoringSnapshot;
}

export interface StatusViewProps extends TelemetryViewProps {
  busy: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onOpenSettings: () => void;
}

export interface SettingsViewProps {
  settings: Settings;
  onSaved: (settings: Settings) => void;
}

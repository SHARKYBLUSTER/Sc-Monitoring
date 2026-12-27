import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "../services/api";
import type { MonitoringSnapshot, Settings } from "../types";

export function useMonitoring() {
  const [snapshot, setSnapshot] = useState<MonitoringSnapshot | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reloadSettings = useCallback(async () => {
    try {
      setSettings(await api.getSettings());
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, []);

  useEffect(() => {
    void reloadSettings();
  }, [reloadSettings]);

  const pollingHz = settings?.polling_hz ?? 5;

  useEffect(() => {
    let active = true;
    let running = false;

    const poll = async () => {
      if (running) return;
      running = true;
      try {
        const next = await api.getSnapshot();
        if (!active) return;
        setSnapshot(next);
        setError(null);
      } catch (cause) {
        if (!active) return;
        setError(errorMessage(cause));
        setSnapshot((previous) => {
          if (!previous) return previous;
          return {
            ...previous,
            connection: "OFFLINE",
            connection_detail: "UI_POLL_ERROR",
            freshness: "STALE",
            frame_sequence: null,
            frame_age_ms: null,
            context: {
              kind: "UNKNOWN",
              raw_kind: "UNKNOWN",
              locomotion: null,
              crew_role: null,
              operator_mode: null,
              seat_name: null,
              player_name: "",
              vehicle_name: null,
              vehicle_type: null,
              menu_open: false,
            },
            fields: {},
            weapons: null,
            tracked_contract: null,
            alerts: [],
          };
        });
      } finally {
        running = false;
      }
    };

    void poll();
    const interval = window.setInterval(() => void poll(), 1000 / pollingHz);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [pollingHz]);

  return { snapshot, settings, setSettings, error, setError, reloadSettings };
}

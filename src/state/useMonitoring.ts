import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "../services/api";
import type { MonitoringSnapshot, Settings } from "../types";
import { freshnessTimerDelay, withFreshnessAt } from "./freshness";

export function useMonitoring() {
  const [snapshot, setSnapshot] = useState<MonitoringSnapshot | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [pollingError, setPollingError] = useState<string | null>(null);
  const [pollNonce, setPollNonce] = useState(0);

  const reloadSettings = useCallback(async () => {
    try {
      setSettings(await api.getSettings());
      setSettingsError(null);
    } catch (cause) {
      setSettingsError(errorMessage(cause));
    }
  }, []);

  const retrySnapshot = useCallback(() => {
    setPollNonce((current) => current + 1);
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
        setSnapshot(withFreshnessAt(next, Date.now()));
        setPollingError(null);
      } catch (cause) {
        if (!active) return;
        setPollingError(errorMessage(cause));
        setSnapshot((previous) => previous ? {
          ...previous,
          connection_detail: "UI_POLL_ERROR",
          freshness: "STALE",
        } : previous);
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
  }, [pollingHz, pollNonce]);

  useEffect(() => {
    if (!snapshot) return;
    const delay = freshnessTimerDelay(snapshot, Date.now());
    if (delay === null) return;
    const timer = window.setTimeout(() => {
      setSnapshot((current) => current ? { ...withFreshnessAt(current, Date.now()) } : current);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [snapshot]);

  return {
    snapshot,
    settings,
    setSettings,
    settingsError,
    setSettingsError,
    pollingError,
    setPollingError,
    reloadSettings,
    retrySnapshot,
  };
}

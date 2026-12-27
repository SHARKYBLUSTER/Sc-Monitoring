import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Panel } from "../components/Panel";
import { api, errorMessage, isMock } from "../services/api";
import { formatNumber } from "../services/format";
import type { CredentialState, MonitorInfo, Settings } from "../types";
import type { SettingsViewProps } from "./viewTypes";

interface Message {
  kind: "success" | "error";
  text: string;
}

export function SettingsView({ settings, onSaved }: SettingsViewProps) {
  const [form, setForm] = useState<Settings>(settings);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [credential, setCredential] = useState<CredentialState>({ configured: false });
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  useEffect(() => setForm(settings), [settings]);

  const refreshMonitors = useCallback(async () => {
    try {
      setMonitors(await api.getMonitors());
    } catch (cause) {
      setMessage({ kind: "error", text: errorMessage(cause) });
    }
  }, []);

  const refreshCredential = useCallback(async () => {
    try {
      setCredential(await api.getCredentialState());
    } catch (cause) {
      setMessage({ kind: "error", text: errorMessage(cause) });
    }
  }, []);

  useEffect(() => {
    void refreshMonitors();
    void refreshCredential();
  }, [refreshMonitors, refreshCredential]);

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setForm((previous) => ({ ...previous, [key]: value }));
    setMessage(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (form.start_minimized && form.start_fullscreen) {
      setMessage({
        kind: "error",
        text: "Choisissez soit le démarrage réduit, soit le démarrage en plein écran.",
      });
      return;
    }
    if (form.alert_critical_ratio < 0
      || form.alert_critical_ratio >= form.alert_warning_ratio
      || form.alert_warning_ratio > 1) {
      setMessage({
        kind: "error",
        text: "Seuils invalides : critique < vigilance, avec des valeurs entre 0 et 100 %.",
      });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const saved = await api.saveSettings(form);
      setForm(saved);
      onSaved(saved);
      setMessage({ kind: "success", text: "Réglages enregistrés." });
    } catch (cause) {
      setMessage({ kind: "error", text: errorMessage(cause) });
    } finally {
      setBusy(false);
    }
  }

  async function placeWindow(monitorId: string) {
    setBusy(true);
    setMessage(null);
    try {
      await api.placeWindow(monitorId);
      const saved = await api.getSettings();
      setForm(saved);
      onSaved(saved);
      setMessage({ kind: "success", text: "Fenêtre déplacée et écran enregistré." });
    } catch (cause) {
      setMessage({ kind: "error", text: errorMessage(cause) });
    } finally {
      setBusy(false);
    }
  }

  async function credentialAction(action: () => Promise<void>, success: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await refreshCredential();
      setMessage({ kind: "success", text: success });
    } catch (cause) {
      setMessage({ kind: "error", text: errorMessage(cause) });
    } finally {
      setBusy(false);
    }
  }

  async function savePassphrase() {
    if (!passphrase) {
      setMessage({ kind: "error", text: "Saisissez une passphrase avant d’enregistrer." });
      return;
    }
    await credentialAction(
      () => api.setPassphrase(passphrase),
      "Passphrase enregistrée dans le Credential Manager Windows. Connexion demandée.",
    );
    setPassphrase("");
  }

  return (
    <div className="view-stack settings-view">
      <header className="page-header">
        <div>
          <h1>Réglages</h1>
          <p>Préférences locales, alertes, placement et identifiant telemetry.</p>
        </div>
      </header>

      {isMock ? (
        <p className="notice warning">
          Mode navigateur simulé : les réglages sont en mémoire et le Credential Manager Windows
          n’est pas accessible.
        </p>
      ) : null}
      {message ? (
        <p className={`notice ${message.kind === "error" ? "error" : "success"}`} role="status">
          {message.text}
        </p>
      ) : null}

      <form onSubmit={submit} className="view-stack">
        <div className="dashboard-grid two-columns">
          <Panel title="Acquisition et interface" subtitle="Préférences locales et comportement au démarrage">
            <div className="settings-fields">
              <label htmlFor="polling">Fréquence d’affichage</label>
              <select
                id="polling"
                value={form.polling_hz}
                onChange={(event) => update("polling_hz", Number(event.target.value) as 2 | 5 | 10)}
              >
                <option value={2}>2 Hz</option>
                <option value={5}>5 Hz · défaut</option>
                <option value={10}>10 Hz</option>
              </select>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={form.auto_connect}
                  onChange={(event) => update("auto_connect", event.target.checked)}
                />
                Connexion automatique au démarrage
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={form.reconnect}
                  onChange={(event) => update("reconnect", event.target.checked)}
                />
                Reconnexion exponentielle avec jitter
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={form.start_minimized}
                  disabled={form.start_fullscreen}
                  onChange={(event) => update("start_minimized", event.target.checked)}
                />
                Démarrer réduit dans la zone de notification
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={form.start_fullscreen}
                  disabled={form.start_minimized}
                  onChange={(event) => update("start_fullscreen", event.target.checked)}
                />
                Démarrer en plein écran Windows
              </label>
              <p className="field-help">
                Le plein écran est appliqué au prochain démarrage sur l’écran sélectionné.
                La commande « Basculer le plein écran » du tray permet d’en sortir.
              </p>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={form.minimize_to_tray}
                  onChange={(event) => update("minimize_to_tray", event.target.checked)}
                />
                Réduire dans la zone de notification
              </label>
            </div>
          </Panel>

          <Panel title="Alertes" subtitle="Ratios bruts, sans conversion ambiguë 0–1 / 0–100">
            <div className="settings-fields">
              <label htmlFor="warning-threshold">Seuil de vigilance (%)</label>
              <input
                id="warning-threshold"
                type="number"
                min={0}
                max={100}
                step={5}
                value={Number((form.alert_warning_ratio * 100).toFixed(2))}
                onChange={(event) => update("alert_warning_ratio", Number(event.target.value) / 100)}
              />
              <label htmlFor="critical-threshold">Seuil critique (%)</label>
              <input
                id="critical-threshold"
                type="number"
                min={0}
                max={100}
                step={5}
                value={Number((form.alert_critical_ratio * 100).toFixed(2))}
                onChange={(event) => update("alert_critical_ratio", Number(event.target.value) / 100)}
              />
              <label htmlFor="hold-duration">Maintien avant atténuation (secondes)</label>
              <input
                id="hold-duration"
                type="number"
                min={0}
                max={5}
                step={0.5}
                value={form.alert_hold_seconds}
                onChange={(event) => update("alert_hold_seconds", Number(event.target.value))}
              />
              <p className="field-help">
                Une aggravation est immédiate. Une amélioration est maintenue pendant cette durée.
                Les alertes MAJOR du catalogue restent critiques.
              </p>
            </div>
          </Panel>
        </div>
        <div className="button-row">
          <button className="button primary" type="submit" disabled={busy}>
            Enregistrer les réglages
          </button>
        </div>
      </form>

      <Panel
        title="Écrans Windows"
        subtitle="PerMonitorV2 · dimensions et placement en pixels physiques · zone utile hors barre des tâches"
        action={<button className="button small secondary" onClick={() => void refreshMonitors()}>Actualiser</button>}
      >
        {monitors.length === 0 ? (
          <p className="empty-state">Aucun écran détecté.</p>
        ) : (
          <div className="monitor-grid">
            {monitors.map((monitor) => (
              <article className="monitor-card" key={monitor.id}>
                <div>
                  <strong>{monitor.name}</strong>
                  {monitor.is_primary ? <span className="tag nominal">Principal</span> : null}
                </div>
                <p>
                  Résolution : {monitor.width} × {monitor.height} · origine {monitor.x}, {monitor.y}
                </p>
                <p>
                  Zone utile : {monitor.work_width} × {monitor.work_height} · origine {monitor.work_x}, {monitor.work_y}
                </p>
                <p>Échelle {formatNumber(monitor.scale_factor, 2)}× · pixels physiques</p>
                <button
                  className="button small secondary"
                  disabled={busy || form.selected_monitor === monitor.id}
                  onClick={() => void placeWindow(monitor.id)}
                >
                  {form.selected_monitor === monitor.id ? "Écran sélectionné" : "Placer ici"}
                </button>
              </article>
            ))}
          </div>
        )}
      </Panel>

      <Panel
        title="Passphrase telemetry"
        subtitle="Stockage Windows Credential Manager · jamais affichée ni journalisée"
      >
        <div className="credential-box">
          <p>
            État : <strong>{credential.configured ? "Identifiant enregistré" : "Aucun identifiant enregistré"}</strong>
          </p>
          <label htmlFor="passphrase">Nouvelle passphrase</label>
          <input
            id="passphrase"
            type="password"
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
            autoComplete="new-password"
            spellCheck={false}
            placeholder="Ne s’affiche pas après validation"
          />
          <div className="button-row">
            <button className="button primary" disabled={busy || !passphrase} onClick={() => void savePassphrase()}>
              Enregistrer et connecter
            </button>
            <button
              className="button secondary"
              disabled={busy || !credential.configured}
              onClick={() => void credentialAction(api.testSavedPassphrase, "Test de connexion réussi.")}
            >
              Tester l’identifiant enregistré
            </button>
            <button
              className="button danger"
              disabled={busy || !credential.configured}
              onClick={() => void credentialAction(api.clearPassphrase, "Identifiant supprimé. Connexion arrêtée.")}
            >
              Supprimer
            </button>
          </div>
          <p className="field-help">
            Le champ est vidé après chaque tentative. L’application ne demande jamais la passphrase
            dans le chat et ne la transmet à aucun service distant.
          </p>
        </div>
      </Panel>
    </div>
  );
}

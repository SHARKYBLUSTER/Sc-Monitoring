import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Panel } from "../components/Panel";
import { api, errorMessage, isMock, onVoiceCapturing, onVoiceResult } from "../services/api";
import { formatNumber } from "../services/format";
import { compatibleVoices, LLM_MODELS, STT_MODELS, TTS_MODELS } from "../types";
import type {
  AudioDevices,
  CredentialState,
  MicTestResult,
  MistralModels,
  MonitorInfo,
  PttStatus,
  Settings,
  SpeechAudio,
  TtsVoice,
} from "../types";
import type { SettingsViewProps } from "./viewTypes";

interface Message {
  kind: "success" | "error";
  text: string;
}

/** Options d'un select de modèle : liste dynamique + valeur courante préservée. */
function modelOptions(list: readonly string[], current: string): string[] {
  return list.includes(current) ? [...list] : [current, ...list];
}

export function SettingsView({ settings, onSaved }: SettingsViewProps) {
  const [form, setForm] = useState<Settings>(settings);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [credential, setCredential] = useState<CredentialState>({ configured: false });
  const [passphrase, setPassphrase] = useState("");
  const [mistralCredential, setMistralCredential] = useState<CredentialState>({ configured: false });
  const [mistralApiKey, setMistralApiKey] = useState("");
  const [capturing, setCapturing] = useState(false);
  const capturingRef = useRef(false);
  const [devices, setDevices] = useState<AudioDevices>({ inputs: [], outputs: [] });
  const [keyTest, setKeyTest] = useState<{ ok: boolean; at: string; detail: string } | null>(null);
  const [micTest, setMicTest] = useState<MicTestResult | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [ttsResult, setTtsResult] = useState<SpeechAudio | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [voiceResult, setVoiceResult] = useState<{
    ok: boolean;
    text: string;
    command?: string | null;
  } | null>(null);
  const [detecting, setDetecting] = useState<"hotkey" | "joystick" | null>(null);
  const [pttStatus, setPttStatus] = useState<PttStatus | null>(null);
  const [models, setModels] = useState<MistralModels | null>(null);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [voices, setVoices] = useState<TtsVoice[] | null>(null);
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

  const refreshMistralCredential = useCallback(async () => {
    try {
      setMistralCredential(await api.getMistralCredentialState());
    } catch (cause) {
      setMessage({ kind: "error", text: errorMessage(cause) });
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    try {
      setDevices(await api.getAudioDevices());
    } catch (cause) {
      setMessage({ kind: "error", text: errorMessage(cause) });
    }
  }, []);

  const refreshPttStatus = useCallback(async () => {
    try {
      setPttStatus(await api.getPttStatus());
    } catch (cause) {
      setMessage({ kind: "error", text: errorMessage(cause) });
    }
  }, []);

  const refreshModels = useCallback(async () => {
    try {
      setModels(await api.getMistralModels());
      setModelsError(null);
    } catch (cause) {
      setModelsError(errorMessage(cause));
    }
    try {
      setVoices(await api.getMistralVoices());
    } catch {
      // Repli silencieux sur le catalogue statique de la famille du modèle.
      setVoices(null);
    }
  }, []);

  useEffect(() => {
    void refreshMonitors();
    void refreshCredential();
    void refreshMistralCredential();
    void refreshDevices();
    void refreshPttStatus();
    void refreshModels();
  }, [refreshMonitors, refreshCredential, refreshMistralCredential, refreshDevices, refreshPttStatus, refreshModels]);

  // Événements du push-to-talk global (raccourci clavier ou bouton manette).
  useEffect(() => {
    let unlistenResult: (() => void) | undefined;
    let unlistenCapturing: (() => void) | undefined;
    void onVoiceResult((payload) => {
      setVoiceResult({ ok: payload.ok, text: payload.text, command: payload.command });
    }).then((unlisten) => {
      unlistenResult = unlisten;
    });
    void onVoiceCapturing((capturing) => {
      capturingRef.current = capturing;
      setCapturing(capturing);
    }).then((unlisten) => {
      unlistenCapturing = unlisten;
    });
    return () => {
      unlistenResult?.();
      unlistenCapturing?.();
    };
  }, []);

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
    if (!Number.isFinite(form.voice_confidence_threshold)
      || form.voice_confidence_threshold < 0
      || form.voice_confidence_threshold > 1) {
      setMessage({
        kind: "error",
        text: "Seuil de confiance vocal invalide : une valeur entre 0 et 100 %.",
      });
      return;
    }
    if (!form.tts_voice_id.trim()) {
      setMessage({
        kind: "error",
        text: "La voix TTS (voice_id) est obligatoire pour la synthèse vocale.",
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

  async function credentialAction(
    action: () => Promise<void>,
    success: string,
    refresh: () => Promise<void> = refreshCredential,
  ) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await refresh();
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

  async function saveMistralKey() {
    if (!mistralApiKey) {
      setMessage({ kind: "error", text: "Saisissez une clé API avant d’enregistrer." });
      return;
    }
    await credentialAction(
      () => api.setMistralApiKey(mistralApiKey),
      "Clé API Mistral enregistrée dans le Credential Manager Windows.",
      refreshMistralCredential,
    );
    setMistralApiKey("");
    setKeyTest(null);
  }

  function now(): string {
    return new Date().toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }

  async function testKey() {
    const candidate = mistralApiKey.trim();
    setBusy(true);
    setMessage(null);
    try {
      await api.testMistralApiKey(candidate || undefined);
      setKeyTest({
        ok: true,
        at: now(),
        detail: candidate ? "clé saisie, non enregistrée" : "clé enregistrée",
      });
    } catch (cause) {
      setKeyTest({ ok: false, at: now(), detail: errorMessage(cause) });
    } finally {
      setBusy(false);
    }
  }

  async function testMic() {
    setBusy(true);
    setMicTest(null);
    setMicError(null);
    try {
      setMicTest(await api.testMicrophone());
    } catch (cause) {
      setMicError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function beginCapture() {
    if (capturingRef.current || busy) return;
    setMessage(null);
    setVoiceResult(null);
    try {
      await api.startVoiceCapture();
      capturingRef.current = true;
      setCapturing(true);
    } catch (cause) {
      setVoiceResult({ ok: false, text: errorMessage(cause) });
    }
  }

  async function endCapture() {
    if (!capturingRef.current) return;
    capturingRef.current = false;
    setCapturing(false);
    setBusy(true);
    try {
      const payload = await api.stopVoiceCapture();
      setVoiceResult(payload);
    } catch (cause) {
      setVoiceResult({ ok: false, text: errorMessage(cause) });
    } finally {
      setBusy(false);
    }
  }

  async function testVoice() {
    setBusy(true);
    setTtsResult(null);
    setTtsError(null);
    try {
      setTtsResult(await api.speakText("Commandes vocales SC Monitoring opérationnelles."));
    } catch (cause) {
      setTtsError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function detectHotkey() {
    setDetecting("hotkey");
    setMessage(null);
    try {
      const combo = await api.captureNextHotkey();
      update("voice_ptt_hotkey", combo);
      setMessage({
        kind: "success",
        text: `Raccourci détecté : ${combo}. Enregistrez les réglages pour l’activer.`,
      });
    } catch (cause) {
      setMessage({ kind: "error", text: errorMessage(cause) });
    } finally {
      setDetecting(null);
      void refreshPttStatus();
    }
  }

  async function detectJoystick() {
    setDetecting("joystick");
    setMessage(null);
    try {
      const binding = await api.captureNextJoystickButton();
      update("voice_ptt_joystick", binding);
      setMessage({
        kind: "success",
        text: `Bouton détecté : ${binding}. Enregistrez les réglages pour l’activer.`,
      });
    } catch (cause) {
      setMessage({ kind: "error", text: errorMessage(cause) });
    } finally {
      setDetecting(null);
      void refreshPttStatus();
    }
  }

  function clearShortcuts() {
    update("voice_ptt_hotkey", "");
    update("voice_ptt_joystick", "");
    setMessage({
      kind: "success",
      text: "Raccourcis effacés du formulaire. Enregistrez les réglages pour désactiver les écouteurs globaux.",
    });
  }

  // Voix compatibles avec le modèle TTS choisi (liste dynamique filtrée par
  // famille, repli statique). Jamais de correction automatique au chargement :
  // la valeur enregistrée est préservée, même hors liste.
  const voiceList = compatibleVoices(form.tts_model, voices);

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
        <Panel
          title="Commandes vocales (IA Mistral)"
          subtitle="Modèles, voix, périphériques, clé API, tests audio et push-to-talk · la clé reste dans le Credential Manager Windows"
          action={
            <div className="button-row">
              <button
                type="button"
                className="button small secondary"
                onClick={() => void refreshModels()}
              >
                Actualiser les modèles et voix
              </button>
              <button
                type="button"
                className="button small secondary"
                onClick={() => void refreshDevices()}
              >
                Actualiser les périphériques
              </button>
            </div>
          }
        >
          <p className="field-help">
            <strong>Clé API Mistral</strong> — stockage Windows Credential Manager, jamais
              affichée, journalisée ou commitée
            </p>
            <div className="credential-box">
              <p>
                État : <strong>{mistralCredential.configured ? "Clé API enregistrée" : "Aucune clé API enregistrée"}</strong>
              </p>
              {keyTest ? (
                <p className={`notice ${keyTest.ok ? "success" : "error"}`} role="status">
                  Dernier test à {keyTest.at} :{" "}
                  {keyTest.ok ? `clé VALIDE (${keyTest.detail})` : `clé INVALIDE — ${keyTest.detail}`}
                </p>
              ) : (
                <p className="field-help">Aucun test de clé effectué pour le moment.</p>
              )}
              <label htmlFor="mistral-api-key">Nouvelle clé API Mistral</label>
              <input
                id="mistral-api-key"
                type="password"
                value={mistralApiKey}
                onChange={(event) => setMistralApiKey(event.target.value)}
                autoComplete="new-password"
                spellCheck={false}
                placeholder="Ne s’affiche pas après validation"
              />
              <div className="button-row">
                <button
                  type="button"
                  className="button primary"
                  disabled={busy || !mistralApiKey}
                  onClick={() => void saveMistralKey()}
                >
                  Enregistrer la clé
                </button>
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy || (!mistralApiKey.trim() && !mistralCredential.configured)}
                  onClick={() => void testKey()}
                >
                  {mistralApiKey.trim() ? "Tester la clé saisie" : "Tester la clé enregistrée"}
                </button>
                <button
                  type="button"
                  className="button danger"
                  disabled={busy || !mistralCredential.configured}
                  onClick={() => {
                    setKeyTest(null);
                    void credentialAction(api.clearMistralApiKey, "Clé API Mistral supprimée.", refreshMistralCredential);
                  }}
                >
                  Supprimer
                </button>
              </div>
              <p className="field-help">
                « Tester la clé saisie » vérifie la clé du champ sans l’enregistrer. La clé ne
                quitte la machine que vers api.mistral.ai en HTTPS. Elle n’est jamais écrite dans
                settings.json, jamais journalisée et ne peut pas être commitée.
              </p>
            </div>

            <p className="field-help">
              <strong>Modèles Mistral</strong> — listes dynamiques via l’API, liste de secours si indisponible
            </p>
            {modelsError ? (
              <p className="notice error" role="status">
                Modèles dynamiques indisponibles : {modelsError} — liste de secours affichée.
              </p>
            ) : null}
            <div className="settings-fields">
            <label htmlFor="stt-model">Modèle de transcription (STT)</label>
            <select
              id="stt-model"
              value={form.stt_model}
              onChange={(event) => update("stt_model", event.target.value)}
            >
              {modelOptions(models?.stt ?? STT_MODELS, form.stt_model).map((model) => (
                <option key={model} value={model}>{model}</option>
              ))}
            </select>
            <label htmlFor="llm-model">Modèle de langage (LLM)</label>
            <select
              id="llm-model"
              value={form.llm_model}
              onChange={(event) => update("llm_model", event.target.value)}
            >
              {modelOptions(models?.llm ?? LLM_MODELS, form.llm_model).map((model) => (
                <option key={model} value={model}>{model}</option>
              ))}
            </select>
            <label htmlFor="tts-model">Modèle de synthèse vocale (TTS)</label>
            <select
              id="tts-model"
              value={form.tts_model}
              onChange={(event) => {
                const model = event.target.value;
                update("tts_model", model);
                // Change de famille de voix si la voix courante est incompatible
                // avec le nouveau modèle (erreur API 3051 sinon).
                const list = compatibleVoices(model, voices);
                if (list.length > 0 && !list.some((voice) => voice.id === form.tts_voice_id)) {
                  update("tts_voice_id", list[0].id);
                }
              }}
            >
              {modelOptions(models?.tts ?? TTS_MODELS, form.tts_model).map((model) => (
                <option key={model} value={model}>{model}</option>
              ))}
            </select>
            <label htmlFor="tts-voice-id">Voix TTS (voice_id Mistral)</label>
            <select
              id="tts-voice-id"
              value={form.tts_voice_id}
              onChange={(event) => update("tts_voice_id", event.target.value)}
            >
              {voiceList.some((voice) => voice.id === form.tts_voice_id) ? null : (
                <option value={form.tts_voice_id}>{form.tts_voice_id} (personnalisée)</option>
              )}
              {voiceList.map((voice) => (
                <option key={voice.id} value={voice.id}>{voice.label}</option>
              ))}
            </select>
            </div>
            <p className="field-help">
              Voix chargées dynamiquement via l’API puis filtrées selon le modèle TTS choisi.
              Une erreur 3051 (« The requested voice is not available for this model »)
              indique une voix incompatible avec le modèle : choisissez une voix de la liste.
            </p>
            <p className="field-help">
              <strong>Périphériques audio</strong>
            </p>
            <div className="settings-fields">
            <label htmlFor="voice-input-device">Micro (entrée audio)</label>
            <select
              id="voice-input-device"
              value={form.voice_input_device ?? ""}
              onChange={(event) => update("voice_input_device", event.target.value || null)}
            >
              <option value="">Défaut système</option>
              {devices.inputs.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            <label htmlFor="voice-output-device">Casque / haut-parleurs (sortie audio)</label>
            <select
              id="voice-output-device"
              value={form.voice_output_device ?? ""}
              onChange={(event) => update("voice_output_device", event.target.value || null)}
            >
              <option value="">Défaut système</option>
              {devices.outputs.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            </div>
            <div className="settings-fields">
            <label className="check-row">
              <input
                type="checkbox"
                checked={form.voice_commands_enabled}
                onChange={(event) => update("voice_commands_enabled", event.target.checked)}
              />
              Commandes vocales actives (classification LLM et actions)
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={form.voice_tts_feedback}
                onChange={(event) => update("voice_tts_feedback", event.target.checked)}
              />
              Feedback vocal (TTS) après une commande
            </label>
            <label htmlFor="voice-confidence">Seuil de confiance des commandes (%)</label>
            <input
              id="voice-confidence"
              type="number"
              min={0}
              max={100}
              step={5}
              value={Number((form.voice_confidence_threshold * 100).toFixed(2))}
              onChange={(event) => update("voice_confidence_threshold", Number(event.target.value) / 100)}
            />
            <label htmlFor="voice-overlay-timeout">Durée d’affichage du retour vocal (s, 0 = persistant)</label>
            <input
              id="voice-overlay-timeout"
              type="number"
              min={0}
              max={60}
              step={1}
              value={form.voice_overlay_timeout_seconds}
              onChange={(event) => update("voice_overlay_timeout_seconds", Number(event.target.value))}
            />
            <p className="field-help">
              <strong>Commandes vocales (phase 2)</strong> — quand actives, chaque transcription est
              classifiée par le modèle LLM choisi puis exécutée si sa confiance atteint le seuil :
              navigation vers une vue de l’application ou action du jeu Star Citizen parmi une
              allowlist fixe (train d’atterrissage, lumières, MobiGlas, ping, modes de vol,
              reset G-meter). Pour les actions jeu, l’option
              <code> server.game.telemetry.trigger.actions.enabled = 1</code> doit être activée
              dans les options du jeu et la passphrase telemetry enregistrée. Toute intention hors
              allowlist ou sous le seuil est ignorée. Désactivé : le push-to-talk ne fait que
              transcrire (phase 1). Après un changement de micro ou de casque, enregistrez les
              réglages avant de relancer les tests audio de cette carte.
            </p>
            </div>

            <p className="field-help">
              <strong>Tests audio et micro</strong> — utilisent les périphériques enregistrés
              dans les réglages
            </p>
            <div className="button-row">
              <button
                type="button"
                className="button secondary"
                disabled={busy || capturing}
                onClick={() => void testMic()}
              >
                Tester le micro (2 s)
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={busy || capturing}
                onClick={() => void testVoice()}
              >
                Tester la voix (TTS)
              </button>
            </div>
            {micTest ? (
              <div role="status">
                <p className="field-help">
                  Micro « {micTest.device} » : niveau crête {Math.round(micTest.peak * 100)} % sur{" "}
                  {micTest.duration_ms / 1000} s{micTest.peak < 0.01 ? " — aucun son détecté, parlez pendant le test" : ""}.
                </p>
                <div
                  style={{ height: "10px", background: "#2b2b2b", borderRadius: "4px", overflow: "hidden" }}
                  role="img"
                  aria-label={`Niveau micro ${Math.round(micTest.peak * 100)} %`}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${Math.min(100, Math.round(micTest.peak * 100))}%`,
                      background: micTest.peak >= 0.01 ? "#4ade80" : "#888888",
                    }}
                  />
                </div>
              </div>
            ) : null}
            {micError ? (
              <p className="notice error" role="status">Test micro échoué : {micError}</p>
            ) : null}
            {ttsResult ? (
              <p className="notice success" role="status">
                Voix jouée sur « {ttsResult.device} » ({(ttsResult.duration_ms / 1000).toFixed(1)} s, {ttsResult.mime}).
              </p>
            ) : null}
            {ttsError ? (
              <p className="notice error" role="status">Test TTS échoué : {ttsError}</p>
            ) : null}

            <label>Push-to-talk à la souris (maintenir le bouton enfoncé)</label>
            <div className="button-row">
              <button
                type="button"
                className="button primary"
                disabled={busy && !capturing}
                onMouseDown={() => void beginCapture()}
                onMouseUp={() => void endCapture()}
                onMouseLeave={() => void endCapture()}
              >
                {capturing ? "Écoute en cours… relâchez pour transcrire" : "Maintenir pour parler"}
              </button>
            </div>
            {voiceResult ? (
              <div className={`notice ${voiceResult.ok ? "success" : "error"}`} role="status">
                {voiceResult.command ? (
                  <>
                    <p>Transcription : {voiceResult.text}</p>
                    <p>Commande : {voiceResult.command}</p>
                  </>
                ) : (
                  <p>
                    {voiceResult.ok
                      ? `Transcription : ${voiceResult.text}`
                      : `Échec : ${voiceResult.text}`}
                  </p>
                )}
              </div>
            ) : null}

            <p className="field-help">
              <strong>Push-to-talk global (clavier et manette)</strong> — fonctionne même sans le
              focus, en plein jeu : maintenez pour parler, relâchez pour transcrire
            </p>
            <div className="settings-fields">
            <label htmlFor="ptt-hotkey">Raccourci push-to-talk global (clavier)</label>
            <div className="button-row">
              <input
                id="ptt-hotkey"
                type="text"
                maxLength={64}
                value={form.voice_ptt_hotkey}
                placeholder="Ex. Ctrl+Shift+V — vide = désactivé"
                onChange={(event) => update("voice_ptt_hotkey", event.target.value)}
              />
              <button
                type="button"
                className="button small secondary"
                disabled={busy || detecting !== null}
                onClick={() => void detectHotkey()}
              >
                {detecting === "hotkey" ? "Appuyez sur la combinaison…" : "Détecter"}
              </button>
            </div>
            <label htmlFor="ptt-joystick">Bouton manette / joystick push-to-talk</label>
            <div className="button-row">
              <input
                id="ptt-joystick"
                type="text"
                maxLength={256}
                value={form.voice_ptt_joystick}
                placeholder="Ex. Throttle - HOTAS Warthog|12 — vide = désactivé"
                onChange={(event) => update("voice_ptt_joystick", event.target.value)}
              />
              <button
                type="button"
                className="button small secondary"
                disabled={busy || detecting !== null}
                onClick={() => void detectJoystick()}
              >
                {detecting === "joystick" ? "Appuyez sur un bouton…" : "Détecter"}
              </button>
              <button
                type="button"
                className="button small secondary"
                disabled={busy || detecting !== null || (!form.voice_ptt_hotkey && !form.voice_ptt_joystick)}
                onClick={clearShortcuts}
              >
                Effacer les raccourcis
              </button>
            </div>
            <p className="field-help">
              « Détecter » attend 10 secondes la prochaine combinaison ou pression de bouton.
              Enregistrez les réglages pour activer le binding.
            </p>
            </div>
            {pttStatus ? (
              <p className="field-help">
                Écouteurs PTT : clavier <strong>{pttStatus.keyboard_hook}</strong>
                {pttStatus.keyboard_events > 0
                  ? ` (${pttStatus.keyboard_events} touche(s) détectée(s)${pttStatus.last_vk !== null ? `, dernier VK 0x${pttStatus.last_vk.toString(16)}` : ""})`
                  : ""}
                {pttStatus.keyboard_error ? ` — ${pttStatus.keyboard_error}` : ""} · manette{" "}
                <strong>{pttStatus.joystick_listener}</strong>
                {pttStatus.joystick_error ? ` — ${pttStatus.joystick_error}` : ""}{" "}
                <button
                  type="button"
                  className="button small secondary"
                  onClick={() => void refreshPttStatus()}
                >
                  Actualiser
                </button>
              </p>
            ) : null}

            <div className="button-row">
              <button className="button primary" type="submit" disabled={busy}>
                Enregistrer les réglages
              </button>
            </div>
        </Panel>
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

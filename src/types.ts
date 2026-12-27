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
  stt_model: string;
  llm_model: string;
  tts_model: string;
  voice_tts_feedback: boolean;
  voice_confidence_threshold: number;
  voice_commands_enabled: boolean;
  voice_overlay_timeout_seconds: number;
  voice_input_device: string | null;
  voice_output_device: string | null;
  tts_voice_id: string;
  voice_ptt_hotkey: string;
  voice_ptt_joystick: string;
}

export const STT_MODELS = ["voxtral-mini-transcribe-3"] as const;
export type SttModel = (typeof STT_MODELS)[number];

export const LLM_MODELS = [
  "ministral-3b-latest",
  "ministral-8b-latest",
  "ministral-14b-latest",
  "mistral-small-latest",
] as const;
export type LlmModel = (typeof LLM_MODELS)[number];

export const TTS_MODELS = ["voxtral-mini-tts-3-0", "voxtral-mini-tts-3-1"] as const;
export type TtsModel = (typeof TTS_MODELS)[number];

export interface TtsVoice {
  id: string;
  label: string;
}

/** Voix prédéfinies Voxtral 3 (format voice_xxx) — docs Mistral « Voices ». */
export const TTS_VOICES_V3: TtsVoice[] = [
  // Français
  { id: "voice_592", label: "Marie — Français (Voxtral 3)" },
  { id: "voice_3137", label: "Manon — Français (Voxtral 3)" },
  { id: "voice_589", label: "Lea — Français (Voxtral 3)" },
  { id: "voice_3141", label: "Camille — Français (Voxtral 3)" },
  { id: "voice_3159", label: "Julien — Français (Voxtral 3)" },
  { id: "voice_3161", label: "Baptiste — Français (Voxtral 3)" },
  // Anglais
  { id: "voice_478", label: "Sheila — Anglais US (Voxtral 3)" },
  { id: "voice_447", label: "Margaret — Anglais US (Voxtral 3)" },
  { id: "voice_485", label: "Rob — Anglais US (Voxtral 3)" },
  { id: "voice_3150", label: "James — Anglais US (Voxtral 3)" },
  { id: "voice_1787", label: "Mary — Anglais UK (Voxtral 3)" },
  { id: "voice_1786", label: "Sky — Anglais UK (Voxtral 3)" },
  { id: "voice_1788", label: "David — Anglais UK (Voxtral 3)" },
  { id: "voice_590", label: "Harriet — Anglais UK (Voxtral 3)" },
  { id: "voice_591", label: "Fred — Anglais UK (Voxtral 3)" },
  // Autres langues
  { id: "voice_483", label: "Elena — Espagnol" },
  { id: "voice_481", label: "Heidi — Allemand" },
  { id: "voice_3158", label: "Jonas — Allemand" },
  { id: "voice_482", label: "Lorenzo — Italien" },
  { id: "voice_480", label: "Gabriela — Portugais" },
  { id: "voice_479", label: "Maryam — Arabe" },
  { id: "voice_3133", label: "Haruto — Japonais" },
  { id: "voice_3142", label: "Mei — Chinois" },
  { id: "voice_3136", label: "Sung — Coréen" },
  { id: "voice_3145", label: "Lotte — Néerlandais" },
  { id: "voice_3134", label: "Lars — Norvégien" },
  { id: "voice_3154", label: "Leon — Polonais" },
  { id: "voice_3138", label: "Oran — Turc" },
];

/** Voix prédéfinies Voxtral 2 (format xx_nom_emotion) — docs Mistral « Voices ». */
export const TTS_VOICES_V2: TtsVoice[] = [
  { id: "fr_marie_neutral", label: "Marie neutre — Français (Voxtral 2)" },
  { id: "fr_marie_happy", label: "Marie joyeuse — Français (Voxtral 2)" },
  { id: "fr_marie_excited", label: "Marie excitée — Français (Voxtral 2)" },
  { id: "fr_marie_curious", label: "Marie curieuse — Français (Voxtral 2)" },
  { id: "fr_marie_sad", label: "Marie triste — Français (Voxtral 2)" },
  { id: "fr_marie_angry", label: "Marie en colère — Français (Voxtral 2)" },
  { id: "gb_jane_neutral", label: "Jane neutre — Anglais UK (Voxtral 2)" },
  { id: "gb_jane_confident", label: "Jane confiante — Anglais UK (Voxtral 2)" },
  { id: "en_paul_neutral", label: "Paul neutre — Anglais US (Voxtral 2)" },
  { id: "en_paul_cheerful", label: "Paul joyeux — Anglais US (Voxtral 2)" },
  { id: "gb_oliver_neutral", label: "Oliver neutre — Anglais UK (Voxtral 2)" },
];

/**
 * Voix de secours selon la famille du modèle TTS sélectionné : les modèles
 * « tts-3 » utilisent le catalogue Voxtral 3 (voice_xxx), les autres le
 * catalogue Voxtral 2. Utilisé quand l'API /v1/audio/voices est injoignable.
 */
export function voicesForModel(modelId: string): readonly TtsVoice[] {
  return modelId.includes("tts-3") ? TTS_VOICES_V3 : TTS_VOICES_V2;
}

/**
 * Vrai si la voix appartient à la famille du modèle TTS : les modèles
 * « tts-3 » n'acceptent que le catalogue Voxtral 3 (ids `voice_xxx`),
 * les autres le catalogue Voxtral 2. Une voix d'une autre famille provoque
 * l'erreur API 3051 « The requested voice is not available for this model ».
 */
export function voiceMatchesModel(modelId: string, voiceId: string): boolean {
  return modelId.includes("tts-3") === voiceId.startsWith("voice_");
}

/**
 * Voix sélectionnables pour un modèle TTS : liste dynamique de l'API filtrée
 * par famille, avec repli sur le catalogue statique de la famille si le
 * filtre ne retourne rien (API injoignable ou catalogue inattendu).
 */
export function compatibleVoices(
  modelId: string,
  dynamic: readonly TtsVoice[] | null,
): TtsVoice[] {
  const source = dynamic ?? voicesForModel(modelId);
  const filtered = source.filter((voice) => voiceMatchesModel(modelId, voice.id));
  return filtered.length > 0 ? filtered : [...voicesForModel(modelId)];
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

export interface AudioDevices {
  inputs: string[];
  outputs: string[];
}

export interface MicTestResult {
  peak: number;
  duration_ms: number;
  device: string;
}

export interface SpeechAudio {
  device: string;
  duration_ms: number;
  mime: string;
}

export interface VoiceResultPayload {
  ok: boolean;
  text: string;
  /** Issue de la commande vocale (phase 2), absente en phase 1. */
  command?: string | null;
}

export interface PttStatus {
  keyboard_hook: string;
  keyboard_error: string | null;
  keyboard_events: number;
  last_vk: number | null;
  joystick_listener: string;
  joystick_error: string | null;
}

/** Listes de modèles classées par usage, issues de GET /v1/models. */
export interface MistralModels {
  llm: string[];
  stt: string[];
  tts: string[];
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
  getMistralCredentialState(): Promise<CredentialState>;
  setMistralApiKey(apiKey: string): Promise<void>;
  clearMistralApiKey(): Promise<void>;
  testMistralApiKey(apiKey?: string): Promise<void>;
  startVoiceCapture(): Promise<void>;
  stopVoiceCapture(): Promise<VoiceResultPayload>;
  speakText(text: string): Promise<SpeechAudio>;
  getAudioDevices(): Promise<AudioDevices>;
  testMicrophone(): Promise<MicTestResult>;
  getJoysticks(): Promise<string[]>;
  captureNextHotkey(): Promise<string>;
  captureNextJoystickButton(): Promise<string>;
  getPttStatus(): Promise<PttStatus>;
  getMistralModels(): Promise<MistralModels>;
  getMistralVoices(): Promise<TtsVoice[]>;
}

export type ViewId =
  | "status"
  | "actor"
  | "quantum"
  | "pilot"
  | "combat"
  | "settings";

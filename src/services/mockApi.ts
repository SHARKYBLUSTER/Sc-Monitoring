import type {
  AppApi,
  ConnectionStatus,
  Context,
  FieldReading,
  MonitorInfo,
  MonitoringSnapshot,
  Settings,
} from "../types";
import { LLM_MODELS, STT_MODELS, TTS_MODELS, TTS_VOICES_V3 } from "../types";
import { DEFAULT_SETTINGS } from "./defaults";

let settings = { ...DEFAULT_SETTINGS };
let connection: ConnectionStatus = "CONNECTED";

const monitors: MonitorInfo[] = [
  {
    id: "display-1", name: "Écran 1", x: 0, y: 0, width: 2560, height: 1440,
    work_x: 0, work_y: 0, work_width: 2560, work_height: 1380,
    scale_factor: 1.5, is_primary: true,
  },
  {
    id: "display-2", name: "Écran 2", x: 2560, y: 0, width: 1920, height: 1080,
    work_x: 2560, work_y: 0, work_width: 1920, work_height: 1040,
    scale_factor: 1, is_primary: false,
  },
  {
    id: "display-3", name: "Écran 3", x: 1280, y: 1440, width: 1920, height: 1080,
    work_x: 1280, work_y: 1440, work_width: 1920, work_height: 1040,
    scale_factor: 1, is_primary: false,
  },
];

function ratioReading(label: string, ratio: number): FieldReading {
  const value = Math.round(ratio * 100);
  return {
    label,
    long_label: null,
    kind: "gauge",
    text: `${value} %`,
    bare: String(value),
    unit: "%",
    value,
    max: 100,
    ratio,
    on: null,
    level: ratio <= 0.1 ? "critical" : ratio <= 0.25 ? "warning" : null,
  };
}

function scalarReading(label: string, value: number, unit: string, digits = 1): FieldReading {
  const bare = value.toFixed(digits);
  return {
    label,
    long_label: null,
    kind: "scalar",
    text: unit ? `${bare} ${unit}` : bare,
    bare,
    unit: unit || null,
    value,
    max: null,
    ratio: null,
    on: null,
    level: null,
  };
}

function countReading(label: string, value: number, text: string): FieldReading {
  return {
    label,
    long_label: null,
    kind: "count",
    text,
    bare: text,
    unit: null,
    value,
    max: null,
    ratio: null,
    on: null,
    level: null,
  };
}

function enumReading(label: string, text: string): FieldReading {
  return {
    label,
    long_label: null,
    kind: "enum",
    text,
    bare: text,
    unit: null,
    value: null,
    max: null,
    ratio: null,
    on: null,
    level: null,
  };
}

function boolReading(label: string, on: boolean, words?: { on: string; off: string }): FieldReading {
  const text = words ? (on ? words.on : words.off) : on ? "Oui" : "Non";
  return {
    label,
    long_label: null,
    kind: "bool",
    text,
    bare: text,
    unit: null,
    value: null,
    max: null,
    ratio: null,
    on,
    level: null,
  };
}

function mockFields(time: number): Record<string, FieldReading> {
  const wave = (speed: number, offset = 0) => (Math.sin(time / speed + offset) + 1) / 2;
  const entries: Record<string, FieldReading> = {
    health: ratioReading("Santé", 0.82 + wave(19) * 0.17),
    oxygen: ratioReading("Oxygène", 0.91 + wave(23) * 0.08),
    hunger: ratioReading("Faim", 0.74),
    thirst: ratioReading("Soif", 0.68),
    body_temp: scalarReading("Température", 37, "°C", 0),
    heart_rate: scalarReading("Fréquence cardiaque", 72 + wave(7) * 12, "bpm", 0),
    intoxication: countReading("DRUG", 0, "SOBER"),
    hull: ratioReading("Coque", 0.88 + wave(29) * 0.1),
    shields: ratioReading("Boucliers", 0.56 + wave(11) * 0.4),
    shield_front: ratioReading("Bouclier avant", 0.62 + wave(11) * 0.3),
    shield_back: ratioReading("Bouclier arrière", 0.58 + wave(13) * 0.3),
    shield_left: ratioReading("Bouclier gauche", 0.52 + wave(17) * 0.3),
    shield_right: ratioReading("Bouclier droit", 0.66 + wave(15) * 0.3),
    h2_fuel: ratioReading("Carburant H2", 0.71 + wave(31) * 0.2),
    qt_fuel: ratioReading("Carburant quantique", 0.64 + wave(37) * 0.2),
    boost_reserves: ratioReading("Réserves de boost", 1),
    boost_output: ratioReading("Push du boost", 0),
    speed: scalarReading("Vitesse", 120 + wave(5) * 80, "m/s"),
    alt: scalarReading("Altitude", 840 + wave(13) * 120, "m", 0),
    radar_alt: scalarReading("Altitude radar", 840 + wave(13) * 120, "m", 0),
    vsi: scalarReading("Vitesse verticale", wave(9) * 8 - 4, "m/s"),
    heading: scalarReading("Cap", (time * 3) % 360, "°", 0),
    g_current: scalarReading("Accélération", wave(6) * 2.4, "g"),
    g_max: scalarReading("Accélération max", 4.2, "g"),
    gravity: scalarReading("Gravité", 1, "g"),
    atmo_density: scalarReading("Densité atmosphérique", 1.225, "kg/m³", 3),
    pressure: scalarReading("Pression", 1013, "hPa", 0),
    ext_temp: scalarReading("Température externe", -18, "°C", 0),
    ambient_radiation: scalarReading("Radiation", 0.02, "", 3),
    pwr_plants: boolReading("Centrale", true, { on: "ON", off: "OFF" }),
    pwr_engines: boolReading("Moteurs", false, { on: "ON", off: "OFF" }),
    pwr_weapons: boolReading("Armes", true, { on: "ON", off: "OFF" }),
    pwr_coolers: boolReading("Refroidissement", false, { on: "ON", off: "OFF" }),
    pwr_life_support: boolReading("Support vie", true, { on: "ON", off: "OFF" }),
    pwr_gravity_gen: boolReading("Générateurs de gravité", false, { on: "ON", off: "OFF" }),
    pwr_sensors: boolReading("Capteurs et radar", true, { on: "ON", off: "OFF" }),
    pwr_shields: boolReading("Générateurs de boucliers", false, { on: "ON", off: "OFF" }),
    pwr_shield_emitters: boolReading("Émetteurs de boucliers", true, { on: "ON", off: "OFF" }),
    qt_state: enumReading("Quantique", "Disponible"),
    qt_dest: enumReading("Destination", "Port Olisar"),
    qt_eta: scalarReading("ETA quantique", 42, "s", 0),
    qt_dist: scalarReading("Distance quantique", 12.4, "Mm"),
    qt_spool: ratioReading("Alignement quantique", 0.82),
    qt_calib: ratioReading("Calibration quantique", 0.94),
    master_mode: enumReading("Mode maître", "Vol spatial"),
    master_spooled: boolReading("Armes amorcées", true, { on: "READY", off: "SPOOLING" }),
    wpn_gimbal: boolReading("Gimbal", true, { on: "ON", off: "OFF" }),
    wpn_ready_count: countReading("Armes prêtes", 0, "0"),
    wpn_total_count: countReading("Armes totales", 6, "6"),
    wpn_preset_name: enumReading("Preset", "N/A"),
    wpn_decoys: countReading("Decoys", 12, "12"),
    wpn_noise: countReading("Noise", 8, "8"),
    ann_hit: enumReading("HIT", "NOMINAL"),
    ann_prox: enumReading("PROX", "NOMINAL"),
    ann_misl: enumReading("MISL", "NOMINAL"),
    ann_radr: enumReading("RADR", "NOMINAL"),
    locomotion: enumReading("Locomotion", "Assis"),
    crew_role: enumReading("Rôle", "Pilote"),
    operator_mode: enumReading("Mode opérateur", "Vol"),
    seat_name: enumReading("Siège", "Pilote"),
    location: enumReading("Position", "Orbite — Stanton"),
    location_system: enumReading("Système", "Stanton"),
    jurisdiction: enumReading("Juridiction", "UEE"),
    armistice_zone: boolReading("Zone d’armistice", false, { on: "ARMISTICE", off: "OPEN" }),
    crime_stat: countReading("Statut judiciaire", 0, "0"),
    uec: {
      ...countReading("UEC", 42, "42 aUEC"),
      long_label: "UEC Balance",
      bare: "42",
      unit: "aUEC",
    },
    veh_name: enumReading("Vaisseau", "Vaisseau de démonstration"),
    veh_class: enumReading("Classe", "Vaisseau spatial"),
    veh_manufacturer: enumReading("Constructeur", "CIG"),
    veh_type: enumReading("Type", "Vaisseau spatial"),
    gear: enumReading("Train d’atterrissage", "DEPLOYED"),
    vtol: enumReading("VTOL", "DEPLOYING"),
    transformation: enumReading("Transformation", "RETRACTED"),
    lights: boolReading("Phares", true),
    doors_open: enumReading("Portes", "CLOSED"),
    doors_lock: enumReading("Verrouillage", "LOCKED"),
    ifcs_coupled: boolReading("IFCS couplé", true),
    ifcs_stability: boolReading("Stabilité assistée", true),
    ifcs_esp: boolReading("ESP", true),
    ifcs_gravity_comp: boolReading("Compensation gravité", true),
    ifcs_g_safe: boolReading("G-safe", true),
    ifcs_speed_limiter: boolReading("Limiteur de vitesse", false),
    ifcs_cruise: boolReading("Croisière", false),
    ifcs_spacebrake_boost: boolReading("Frein spatial + boost", true),
    ifcs_prox_assist: boolReading("Assistance proximité", true),
    boost_engaged: boolReading("Boost engagé", false, { on: "ENGAGED", off: "OFF" }),
    boost_critical: boolReading("Boost critique", false, { on: "CRITICAL", off: "NO" }),
    is_landed: boolReading("Atterri", false, { on: "LND", off: "AIR" }),
    breathable: boolReading("Atmosphère respirable", true, { on: "BREATHABLE", off: "HAZARDOUS" }),
    turret_light_amp: boolReading("Amplification tourelle", false),
  };
  return entries;
}

function emptySnapshot(): MonitoringSnapshot {
  return {
    snapshot_version: 2,
    sdk_schema: "sc.game.telemetry.v1",
    sdk_tag: "sc-5.0.4",
    snapshot_created_unix_ms: Date.now(),
    connection,
    connection_detail: null,
    freshness: "UNKNOWN",
    frame_sequence: null,
    frame_age_ms: null,
    last_progress_unix_ms: null,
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
}

function mockSnapshot(): MonitoringSnapshot {
  if (connection !== "CONNECTED") return emptySnapshot();
  const now = Date.now();
  const time = now / 1000;
  const contexts: Context[] = ["PILOT", "QUANTUM", "COMBAT", "ON_FOOT", "TURRET"];
  const context = contexts[Math.floor(time / 8) % contexts.length];
  const sequence = Math.floor(time * 20);
  const locomotion = context === "ON_FOOT" ? "on_foot" : "seated";
  const crewRole = context === "ON_FOOT" ? "unspecified" : context === "TURRET" ? "gunner" : "pilot";
  const operatorMode = context === "ON_FOOT"
    ? "inactive"
    : context === "QUANTUM"
      ? "quantum_navigation"
      : context === "COMBAT"
        ? "combat"
        : context === "TURRET"
          ? "turret"
          : "flight";
  const seatName = context === "ON_FOOT" ? null : context === "TURRET" ? "Tourelle dorsale" : "Pilote";
  const fields: Record<string, FieldReading> = {
    ...mockFields(time),
    locomotion: enumReading("Locomotion", locomotion),
    crew_role: enumReading("Rôle", crewRole),
    operator_mode: enumReading("Mode opérateur", operatorMode),
    seat_name: enumReading("Siège", seatName ?? "N/D"),
  };
  const alerts: MonitoringSnapshot["alerts"] = [];
  if (context === "COMBAT") {
    fields.ann_hit = enumReading("HIT", "MINOR ON");
    fields.ann_prox = enumReading("PROX", "MINOR FLASHING");
    fields.ann_misl = enumReading("MISL", "MAJOR ON");
    fields.ann_radr = enumReading("RADR", "MAJOR FLASHING");
  }
  const shieldRatio = fields.shields.ratio;
  if (shieldRatio !== null && shieldRatio < 0.25) {
    alerts.push({ field_id: "shields", level: "WARNING", ratio: shieldRatio });
  }
  return {
    ...emptySnapshot(),
    connection: "CONNECTED",
    snapshot_created_unix_ms: now,
    freshness: "FRESH",
    frame_sequence: sequence,
    frame_age_ms: 50,
    last_progress_unix_ms: now - 50,
    context: {
      kind: context,
      raw_kind: context,
      locomotion,
      crew_role: crewRole,
      operator_mode: operatorMode,
      seat_name: seatName,
      player_name: "Aurora MR",
      vehicle_name: context === "ON_FOOT" ? null : "Vaisseau de démonstration",
      vehicle_type: context === "ON_FOOT" ? null : "spaceship",
      menu_open: false,
    },
    fields,
    weapons: context === "ON_FOOT" ? null : {
      preset_index: 0,
      preset_name: "",
      weapons: [
        { name: "Répéteur S1", powered: true, ready_to_fire: false, in_preset: true },
        { name: "Laser S2", powered: true, ready_to_fire: false, in_preset: true },
        { name: "Répéteur S3", powered: true, ready_to_fire: false, in_preset: true },
        { name: "Laser S4", powered: true, ready_to_fire: false, in_preset: false },
        { name: "Répéteur S5", powered: true, ready_to_fire: false, in_preset: true },
        { name: "Laser S6", powered: true, ready_to_fire: false, in_preset: true },
      ],
      countermeasures: [{ kind: "decoy", amount: 12 }, { kind: "noise", amount: 8 }],
    },
    tracked_contract: {
      revision: 1,
      title: "Contrat simulé",
      objective: "Démonstration volatile, aucune donnée réelle",
      objectives_completed: 1,
      objectives_total: 3,
      pending: false,
    },
    alerts,
  };
}

export const mockApi: AppApi = {
  async getSnapshot() { return mockSnapshot(); },
  async getSettings() { return { ...settings }; },
  async saveSettings(next) { settings = { ...next }; return { ...settings }; },
  async getMonitors() { return monitors.map((monitor) => ({ ...monitor })); },
  async placeWindow(monitorId) { settings.selected_monitor = monitorId; },
  async getCredentialState() { return { configured: false }; },
  async setPassphrase() { throw new Error("Identifiants disponibles uniquement dans Tauri"); },
  async clearPassphrase() { throw new Error("Identifiants disponibles uniquement dans Tauri"); },
  async testSavedPassphrase() { throw new Error("Identifiants disponibles uniquement dans Tauri"); },
  async connect() { connection = "CONNECTED"; },
  async disconnect() { connection = "OFFLINE"; },
  async toggleFullscreen() { throw new Error("Plein écran Windows disponible uniquement dans Tauri"); },
  async quit() { throw new Error("Arrêt Windows disponible uniquement dans Tauri"); },
  async getMistralCredentialState() { return { configured: false }; },
  async setMistralApiKey() { throw new Error("Clé API disponible uniquement dans Tauri"); },
  async clearMistralApiKey() { throw new Error("Clé API disponible uniquement dans Tauri"); },
  async testMistralApiKey() { throw new Error("Clé API disponible uniquement dans Tauri"); },
  async startVoiceCapture() { /* capture simulée en mode navigateur */ },
  async stopVoiceCapture() {
    return {
      ok: true,
      text: "Transcription simulée : « affiche la vue connexion » (mode navigateur, aucune audio réelle).",
      command: null,
    };
  },
  async speakText() {
    return { device: "Casque simulé", duration_ms: 1200, mime: "audio/wav" };
  },
  async getAudioDevices() {
    return {
      inputs: ["Micro simulé (mode navigateur)"],
      outputs: ["Casque simulé (mode navigateur)", "Haut-parleurs simulés"],
    };
  },
  async testMicrophone() {
    return { peak: 0.42, duration_ms: 2000, device: "Micro simulé (mode navigateur)" };
  },
  async getJoysticks() {
    return ["Manette simulée (mode navigateur)"];
  },
  async captureNextHotkey() {
    return "Ctrl+Shift+V";
  },
  async captureNextJoystickButton() {
    return "Manette simulée (mode navigateur)|0";
  },
  async getPttStatus() {
    return {
      keyboard_hook: "actif",
      keyboard_error: null,
      keyboard_events: 0,
      last_vk: null,
      joystick_listener: "actif",
      joystick_error: null,
    };
  },
  async getMistralModels() {
    return {
      llm: [...LLM_MODELS],
      stt: [...STT_MODELS],
      tts: [...TTS_MODELS],
    };
  },
  async getMistralVoices() {
    return [...TTS_VOICES_V3];
  },
};

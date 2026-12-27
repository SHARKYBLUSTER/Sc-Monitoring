//! Push-to-talk global : clavier via polling `GetAsyncKeyState` (global, sans
//! focus, sans hook ni boucle de messages) et boutons manette/joystick via
//! gilrs (backend Windows.Gaming.Input RawGameController, qui voit les
//! périphériques HID génériques type HOTAS). Les deux sources alimentent un
//! dispatcher unique qui pilote la capture vocale existante et émet des
//! événements Tauri vers le frontend.

use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{mpsc::Sender as StdSender, Mutex, OnceLock, PoisonError};
use std::time::{Duration, Instant};

use gilrs::{EventType, Gilrs};
use sc_telemetry_proto::v1::TriggerGameActionStatus;
use serde::Serialize;
use tauri::{AppHandle, Emitter, EventTarget};
use tokio::sync::mpsc::Sender;
use windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
use zeroize::Zeroizing;

use crate::commands::{self, VoiceCommand};
use crate::credentials::{CredentialStore, MistralCredentialStore};
use crate::logging;
use crate::mistral::MistralClient;
use crate::settings::{Settings, SettingsStore};
use crate::telemetry;
use crate::voice::VoiceCapture;

const CAPTURE_TIMEOUT: Duration = Duration::from_secs(10);
const POLL_INTERVAL: Duration = Duration::from_millis(10);

// ---------------------------------------------------------------------------
// Parseurs purs (unitairement testés)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct HotkeySpec {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub win: bool,
    pub key_vk: u32,
}

/// Convertit un nom de touche en code virtuel Windows (VK).
pub fn vk_for_key(upper: &str) -> Option<u32> {
    if upper.len() == 1 {
        let byte = upper.as_bytes()[0];
        if byte.is_ascii_uppercase() || byte.is_ascii_digit() {
            // 'A'..'Z' = 0x41..0x5A, '0'..'9' = 0x30..0x39 : le code ASCII est le VK.
            return Some(u32::from(byte));
        }
        return None;
    }
    if let Some(digits) = upper.strip_prefix('F') {
        if let Ok(number) = digits.parse::<u32>() {
            if (1..=12).contains(&number) {
                return Some(0x70 + number - 1); // F1 = 0x70
            }
        }
        return None;
    }
    match upper {
        "SPACE" => Some(0x20),
        "ENTER" | "RETURN" => Some(0x0D),
        "ESCAPE" | "ESC" => Some(0x1B),
        "TAB" => Some(0x09),
        "BACKSPACE" => Some(0x08),
        "DELETE" | "DEL" => Some(0x2E),
        "INSERT" | "INS" => Some(0x2D),
        "HOME" => Some(0x24),
        "END" => Some(0x23),
        "PAGEUP" => Some(0x21),
        "PAGEDOWN" => Some(0x22),
        "UP" => Some(0x26),
        "DOWN" => Some(0x28),
        "LEFT" => Some(0x25),
        "RIGHT" => Some(0x27),
        _ => None,
    }
}

/// Nom canonique d'une touche à partir de son VK (pour l'affichage).
pub fn key_name_for_vk(vk: u32) -> String {
    if (0x41..=0x5A).contains(&vk) || (0x30..=0x39).contains(&vk) {
        return char::from_u32(vk).unwrap_or('?').to_string();
    }
    if (0x70..=0x7B).contains(&vk) {
        return format!("F{}", vk - 0x70 + 1);
    }
    match vk {
        0x20 => "Space".to_string(),
        0x0D => "Enter".to_string(),
        0x1B => "Escape".to_string(),
        0x09 => "Tab".to_string(),
        0x08 => "Backspace".to_string(),
        0x2E => "Delete".to_string(),
        0x2D => "Insert".to_string(),
        0x24 => "Home".to_string(),
        0x23 => "End".to_string(),
        0x21 => "PageUp".to_string(),
        0x22 => "PageDown".to_string(),
        0x26 => "Up".to_string(),
        0x28 => "Down".to_string(),
        0x25 => "Left".to_string(),
        0x27 => "Right".to_string(),
        _ => format!("VK{vk}"),
    }
}

/// Parse une combinaison type « Ctrl+Shift+V ». Une seule touche principale,
/// modificateurs parmi Ctrl/Alt/Shift/Win.
pub fn parse_hotkey(text: &str) -> Result<HotkeySpec, &'static str> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err("PTT_HOTKEY_EMPTY");
    }
    let mut spec = HotkeySpec {
        ctrl: false,
        alt: false,
        shift: false,
        win: false,
        key_vk: 0,
    };
    let mut key_seen = false;
    for part in trimmed.split('+') {
        let token = part.trim();
        if token.is_empty() {
            return Err("PTT_HOTKEY_INVALID");
        }
        let upper = token.to_ascii_uppercase();
        match upper.as_str() {
            "CTRL" | "CONTROL" => {
                if spec.ctrl {
                    return Err("PTT_HOTKEY_INVALID");
                }
                spec.ctrl = true;
            }
            "ALT" => {
                if spec.alt {
                    return Err("PTT_HOTKEY_INVALID");
                }
                spec.alt = true;
            }
            "SHIFT" => {
                if spec.shift {
                    return Err("PTT_HOTKEY_INVALID");
                }
                spec.shift = true;
            }
            "WIN" | "CMD" | "SUPER" => {
                if spec.win {
                    return Err("PTT_HOTKEY_INVALID");
                }
                spec.win = true;
            }
            _ => {
                if key_seen {
                    return Err("PTT_HOTKEY_INVALID");
                }
                spec.key_vk = vk_for_key(&upper).ok_or("PTT_HOTKEY_INVALID")?;
                key_seen = true;
            }
        }
    }
    if !key_seen {
        return Err("PTT_HOTKEY_INVALID");
    }
    Ok(spec)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct JoystickSpec {
    pub device: String,
    pub code: u32,
}

/// Parse un binding manette « Nom du périphérique|code » (le code est le
/// code brut gilrs du bouton, capturé automatiquement via « Détecter »).
pub fn parse_joystick_binding(text: &str) -> Result<JoystickSpec, &'static str> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err("PTT_JOYSTICK_EMPTY");
    }
    let (device, code) = trimmed.rsplit_once('|').ok_or("PTT_JOYSTICK_INVALID")?;
    let device = device.trim();
    if device.is_empty() {
        return Err("PTT_JOYSTICK_INVALID");
    }
    let code = code
        .trim()
        .parse::<u32>()
        .map_err(|_| "PTT_JOYSTICK_INVALID")?;
    Ok(JoystickSpec {
        device: device.to_string(),
        code,
    })
}

pub fn format_joystick_binding(device: &str, code: u32) -> String {
    format!("{device}|{code}")
}

// ---------------------------------------------------------------------------
// Événements et dispatcher
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy)]
pub enum PttEvent {
    Start,
    Stop,
}

#[derive(Serialize, Clone)]
pub struct VoiceResultPayload {
    pub ok: bool,
    pub text: String,
    /// Issue de la commande vocale (phase 2) : description de l'action
    /// exécutée ou code d'erreur. Absent quand les commandes vocales sont
    /// désactivées (comportement phase 1 inchangé).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
}

pub struct PttContext {
    pub app: AppHandle,
    pub capture: VoiceCapture,
    pub credentials: MistralCredentialStore,
    pub game_credentials: CredentialStore,
    pub settings: SettingsStore,
    pub client: MistralClient,
}

fn emit_result(app: &AppHandle, ok: bool, text: String) {
    let _ = app.emit(
        "voice-result",
        VoiceResultPayload {
            ok,
            text,
            command: None,
        },
    );
}

/// Dispatcher unique : reçoit Start/Stop du clavier et du thread manette,
/// pilote la capture et la transcription, émet « voice-capturing » et
/// « voice-result » vers le frontend.
pub fn spawn_dispatcher(ctx: PttContext) -> Sender<PttEvent> {
    let (tx, mut rx) = tokio::sync::mpsc::channel::<PttEvent>(8);
    tauri::async_runtime::spawn(async move {
        let mut capturing = false;
        while let Some(event) = rx.recv().await {
            match event {
                PttEvent::Start => {
                    if capturing {
                        continue;
                    }
                    let device = ctx.settings.get().voice_input_device;
                    let capture = ctx.capture.clone();
                    let started = tokio::task::spawn_blocking(move || capture.start(device)).await;
                    match started {
                        Ok(Ok(())) => {
                            capturing = true;
                            let _ = ctx.app.emit("voice-capturing", true);
                        }
                        Ok(Err(code)) => emit_result(&ctx.app, false, code.to_string()),
                        Err(_) => emit_result(&ctx.app, false, "VOICE_STREAM_ERROR".to_string()),
                    }
                }
                PttEvent::Stop => {
                    if !capturing {
                        continue;
                    }
                    capturing = false;
                    let _ = ctx.app.emit("voice-capturing", false);
                    let capture = ctx.capture.clone();
                    let stopped = tokio::task::spawn_blocking(move || capture.stop()).await;
                    let wav = match stopped {
                        Ok(Ok(wav)) => wav,
                        Ok(Err(code)) => {
                            emit_result(&ctx.app, false, code.to_string());
                            continue;
                        }
                        Err(_) => {
                            emit_result(&ctx.app, false, "VOICE_STREAM_ERROR".to_string());
                            continue;
                        }
                    };
                    process_capture(
                        &ctx.app,
                        &ctx.credentials,
                        &ctx.game_credentials,
                        &ctx.settings,
                        &ctx.client,
                        wav,
                    )
                    .await;
                }
            }
        }
    });
    tx
}

/// Émet « voice-result » et renvoie le payload (pour l'appelant IPC).
pub fn emit_payload(
    app: &AppHandle,
    ok: bool,
    text: String,
    command: Option<String>,
) -> VoiceResultPayload {
    let payload = VoiceResultPayload { ok, text, command };
    let _ = app.emit("voice-result", payload.clone());
    payload
}

/// Pipeline partagé après une capture — dispatcher PTT global et commande IPC
/// du bouton « Maintenir pour parler » : transcription, puis si
/// `voice_commands_enabled`, classification LLM et exécution validée.
/// Émet « voice-result » dans tous les cas et renvoie le payload.
pub async fn process_capture(
    app: &AppHandle,
    credentials: &MistralCredentialStore,
    game_credentials: &CredentialStore,
    settings: &SettingsStore,
    client: &MistralClient,
    wav: Vec<u8>,
) -> VoiceResultPayload {
    let api_key = match credentials.get() {
        Ok(Some(key)) => key,
        Ok(None) => {
            return emit_payload(app, false, "MISTRAL_API_KEY_MISSING".to_string(), None);
        }
        Err(code) => return emit_payload(app, false, code.to_string(), None),
    };
    let model = settings.get().stt_model;
    let transcript = match client.transcribe(api_key.as_str(), &model, wav).await {
        Ok(text) => text,
        Err(error) => return emit_payload(app, false, error, None),
    };
    if !settings.get().voice_commands_enabled {
        return emit_payload(app, true, transcript, None);
    }
    run_voice_command(
        app,
        game_credentials,
        settings,
        client,
        &api_key,
        transcript,
    )
    .await
}

/// Phase 2 : classification de l'intention par LLM puis exécution validée.
/// Le LLM propose, le Rust dispose : re-validation contre les allowlists
/// fixes de `commands` et le seuil de confiance avant toute action.
async fn run_voice_command(
    app: &AppHandle,
    game_credentials: &CredentialStore,
    settings: &SettingsStore,
    client: &MistralClient,
    api_key: &Zeroizing<String>,
    transcript: String,
) -> VoiceResultPayload {
    let current = settings.get();
    let intent = match client
        .classify_intent(api_key.as_str(), &current.llm_model, &transcript)
        .await
    {
        Ok(intent) => intent,
        Err(error) => return emit_payload(app, false, transcript, Some(error)),
    };
    let command = match commands::resolve_command(&intent, current.voice_confidence_threshold) {
        Ok(command) => command,
        Err(code) => {
            return emit_payload(
                app,
                false,
                transcript,
                Some(format!(
                    "{code} (confiance {:.0} %)",
                    intent.confidence * 100.0
                )),
            );
        }
    };
    let description = commands::describe(&command);
    match command {
        VoiceCommand::Navigate(view) => {
            let _ = app.emit_to(EventTarget::window("main"), "view-requested", view);
            let payload = emit_payload(app, true, transcript, Some(description.clone()));
            if current.voice_tts_feedback {
                speak_feedback(client, api_key, &current, &description).await;
            }
            payload
        }
        VoiceCommand::GameAction(action) => {
            let stored = match game_credentials.get() {
                Ok(Some(stored)) => stored,
                Ok(None) => {
                    return emit_payload(
                        app,
                        false,
                        transcript,
                        Some("CREDENTIAL_MISSING".to_string()),
                    );
                }
                Err(code) => {
                    return emit_payload(app, false, transcript, Some(code.to_string()));
                }
            };
            match telemetry::trigger_action(telemetry::TELEMETRY_ADDR, &stored, action).await {
                Ok(TriggerGameActionStatus::Ok) => {
                    let payload = emit_payload(app, true, transcript, Some(description.clone()));
                    if current.voice_tts_feedback {
                        speak_feedback(client, api_key, &current, &description).await;
                    }
                    payload
                }
                Ok(status) => emit_payload(
                    app,
                    false,
                    transcript,
                    Some(telemetry::trigger_status_code(status).to_string()),
                ),
                Err(code) => emit_payload(app, false, transcript, Some(code)),
            }
        }
    }
}

/// Feedback TTS optionnel : une erreur de synthèse ne masque jamais le
/// résultat de la commande, déjà émis.
async fn speak_feedback(
    client: &MistralClient,
    api_key: &Zeroizing<String>,
    current: &Settings,
    text: &str,
) {
    let speech = match client
        .speak(
            api_key.as_str(),
            &current.tts_model,
            &current.tts_voice_id,
            text,
        )
        .await
    {
        Ok(speech) => speech,
        Err(_) => return,
    };
    let mime = crate::mistral::sniff_audio_mime(&speech.bytes).to_string();
    let content_type = speech.content_type.clone();
    let device = current.voice_output_device.clone();
    let _ = tokio::task::spawn_blocking(move || {
        crate::audio::play_audio(speech.bytes, device.as_deref(), &mime, &content_type)
    })
    .await;
}

// ---------------------------------------------------------------------------
// Clavier : polling GetAsyncKeyState (global, sans focus)
// ---------------------------------------------------------------------------

const VK_SHIFT: u32 = 0x10;
const VK_CONTROL: u32 = 0x11;
const VK_MENU: u32 = 0x12;
const VK_LWIN: u32 = 0x5B;
const VK_RWIN: u32 = 0x5C;
const VK_LSHIFT: u32 = 0xA0;
const VK_RSHIFT: u32 = 0xA1;
const VK_LCONTROL: u32 = 0xA2;
const VK_RCONTROL: u32 = 0xA3;
const VK_LMENU: u32 = 0xA4;
const VK_RMENU: u32 = 0xA5;

fn is_modifier_vk(vk: u32) -> bool {
    matches!(
        vk,
        VK_SHIFT
            | VK_CONTROL
            | VK_MENU
            | VK_LSHIFT
            | VK_RSHIFT
            | VK_LCONTROL
            | VK_RCONTROL
            | VK_LMENU
            | VK_RMENU
            | VK_LWIN
            | VK_RWIN
    )
}

fn any_pressed(pressed: &HashSet<u32>, codes: &[u32]) -> bool {
    codes.iter().any(|code| pressed.contains(code))
}

fn modifiers_pressed(pressed: &HashSet<u32>, spec: &HotkeySpec) -> bool {
    (!spec.ctrl || any_pressed(pressed, &[VK_CONTROL, VK_LCONTROL, VK_RCONTROL]))
        && (!spec.alt || any_pressed(pressed, &[VK_MENU, VK_LMENU, VK_RMENU]))
        && (!spec.shift || any_pressed(pressed, &[VK_SHIFT, VK_LSHIFT, VK_RSHIFT]))
        && (!spec.win || any_pressed(pressed, &[VK_LWIN, VK_RWIN]))
}

/// Toutes les touches suivies par le polling : modificateurs, lettres,
/// chiffres, F1-F12 et touches nommées reconnues par `vk_for_key`.
static TRACKED_VKS: OnceLock<Vec<u32>> = OnceLock::new();

fn tracked_vks() -> &'static [u32] {
    TRACKED_VKS.get_or_init(|| {
        let mut vks: Vec<u32> = vec![
            VK_SHIFT,
            VK_CONTROL,
            VK_MENU,
            VK_LSHIFT,
            VK_RSHIFT,
            VK_LCONTROL,
            VK_RCONTROL,
            VK_LMENU,
            VK_RMENU,
            VK_LWIN,
            VK_RWIN,
        ];
        vks.extend(0x30..=0x39); // chiffres
        vks.extend(0x41..=0x5A); // lettres
        vks.extend(0x70..=0x7B); // F1-F12
        vks.extend([
            0x20, 0x0D, 0x1B, 0x09, 0x08, 0x2E, 0x2D, 0x24, 0x23, 0x21, 0x22, 0x25, 0x26, 0x27,
            0x28,
        ]);
        vks.sort_unstable();
        vks.dedup();
        vks
    })
}

/// État courant d'une touche via GetAsyncKeyState (bit de poids fort = enfoncée).
fn is_key_down(vk: u32) -> bool {
    let state = unsafe { GetAsyncKeyState(vk as i32) };
    (state as u16) & 0x8000 != 0
}

fn poll_pressed_keys() -> HashSet<u32> {
    tracked_vks()
        .iter()
        .copied()
        .filter(|vk| is_key_down(*vk))
        .collect()
}

struct CaptureKbdState {
    pressed: HashSet<u32>,
    tx: Option<StdSender<String>>,
}

static CAPTURE_KBD: OnceLock<Mutex<CaptureKbdState>> = OnceLock::new();

// Statut exposé à l'UI (la release n'a pas de console).
static KEYBOARD_RUNNING: AtomicBool = AtomicBool::new(false);
static KEYBOARD_EVENTS: AtomicU64 = AtomicU64::new(0);
static LAST_VK: AtomicU32 = AtomicU32::new(0);
static JOYSTICK_RUNNING: AtomicBool = AtomicBool::new(false);
static JOYSTICK_ERROR: OnceLock<Mutex<Option<String>>> = OnceLock::new();

fn set_listener_error(cell: &OnceLock<Mutex<Option<String>>>, error: Option<String>) {
    let lock = cell.get_or_init(|| Mutex::new(None));
    *lock.lock().unwrap_or_else(PoisonError::into_inner) = error;
}

fn listener_error(cell: &OnceLock<Mutex<Option<String>>>) -> Option<String> {
    cell.get()
        .and_then(|lock| lock.lock().unwrap_or_else(PoisonError::into_inner).clone())
}

#[derive(Serialize)]
pub struct PttStatus {
    pub keyboard_hook: String,
    pub keyboard_error: Option<String>,
    pub keyboard_events: u64,
    pub last_vk: Option<u32>,
    pub joystick_listener: String,
    pub joystick_error: Option<String>,
}

pub fn ptt_status() -> PttStatus {
    let joystick_error = listener_error(&JOYSTICK_ERROR);
    let last_vk = LAST_VK.load(Ordering::Relaxed);
    PttStatus {
        keyboard_hook: if KEYBOARD_RUNNING.load(Ordering::Relaxed) {
            "actif".to_string()
        } else {
            "non démarré".to_string()
        },
        keyboard_error: None,
        keyboard_events: KEYBOARD_EVENTS.load(Ordering::Relaxed),
        last_vk: (last_vk != 0).then_some(last_vk),
        joystick_listener: if JOYSTICK_RUNNING.load(Ordering::Relaxed) {
            "actif".to_string()
        } else if joystick_error.is_some() {
            "en échec".to_string()
        } else {
            "non démarré".to_string()
        },
        joystick_error,
    }
}

/// Construit la chaîne canonique « Ctrl+Alt+Shift+Win+Touche » pour la capture.
fn capture_combo_string(pressed: &HashSet<u32>, key_vk: u32) -> String {
    let mut parts: Vec<String> = Vec::new();
    if any_pressed(pressed, &[VK_CONTROL, VK_LCONTROL, VK_RCONTROL]) {
        parts.push("Ctrl".to_string());
    }
    if any_pressed(pressed, &[VK_MENU, VK_LMENU, VK_RMENU]) {
        parts.push("Alt".to_string());
    }
    if any_pressed(pressed, &[VK_SHIFT, VK_LSHIFT, VK_RSHIFT]) {
        parts.push("Shift".to_string());
    }
    if any_pressed(pressed, &[VK_LWIN, VK_RWIN]) {
        parts.push("Win".to_string());
    }
    parts.push(key_name_for_vk(key_vk));
    parts.join("+")
}

fn keyboard_polling_thread(settings: SettingsStore, tx: Sender<PttEvent>) {
    KEYBOARD_RUNNING.store(true, Ordering::Relaxed);
    logging::detail("ptt keyboard polling started");
    let mut active = false;
    let mut previous: HashSet<u32> = HashSet::new();
    loop {
        let now_down = poll_pressed_keys();

        // Nouvelles touches enfoncées depuis le poll précédent.
        let newly_down: Vec<u32> = now_down.difference(&previous).copied().collect();
        if !newly_down.is_empty() {
            KEYBOARD_EVENTS.fetch_add(newly_down.len() as u64, Ordering::Relaxed);
            if let Some(last) = newly_down.last() {
                LAST_VK.store(*last, Ordering::Relaxed);
            }
        }

        // Mode capture (« Détecter ») : première touche non-modificateur.
        if let Some(cell) = CAPTURE_KBD.get() {
            let mut capture = cell.lock().unwrap_or_else(PoisonError::into_inner);
            for vk in &newly_down {
                if !is_modifier_vk(*vk) {
                    if let Some(sender) = capture.tx.take() {
                        let combo = capture_combo_string(&now_down, *vk);
                        let _ = sender.send(combo);
                    }
                    break;
                }
            }
            capture.pressed = now_down.clone();
        }

        // Push-to-talk configuré.
        if let Ok(spec) = parse_hotkey(&settings.get().voice_ptt_hotkey) {
            let combo_down = modifiers_pressed(&now_down, &spec) && now_down.contains(&spec.key_vk);
            if combo_down && !active {
                active = true;
                let _ = tx.blocking_send(PttEvent::Start);
            } else if !combo_down && active {
                active = false;
                let _ = tx.blocking_send(PttEvent::Stop);
            }
        } else if active {
            active = false;
            let _ = tx.blocking_send(PttEvent::Stop);
        }

        previous = now_down;
        std::thread::sleep(POLL_INTERVAL);
    }
}

pub fn spawn_keyboard_listener(settings: SettingsStore, tx: Sender<PttEvent>) {
    std::thread::spawn(move || keyboard_polling_thread(settings, tx));
}

/// Capture la prochaine combinaison clavier pressée (10 s max) via le thread
/// de polling (lancé au démarrage de l'application).
pub fn capture_next_hotkey() -> Result<String, String> {
    if !KEYBOARD_RUNNING.load(Ordering::Relaxed) {
        return Err("PTT_KEYBOARD_HOOK_NOT_RUNNING".to_string());
    }
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    {
        let cell = CAPTURE_KBD.get_or_init(|| {
            Mutex::new(CaptureKbdState {
                pressed: HashSet::new(),
                tx: None,
            })
        });
        let mut capture = cell.lock().unwrap_or_else(PoisonError::into_inner);
        capture.pressed = poll_pressed_keys();
        capture.tx = Some(tx);
    }
    let result = rx.recv_timeout(CAPTURE_TIMEOUT);
    if let Some(cell) = CAPTURE_KBD.get() {
        let mut capture = cell.lock().unwrap_or_else(PoisonError::into_inner);
        capture.tx = None;
    }
    result.map_err(|_| "PTT_CAPTURE_TIMEOUT".to_string())
}

// ---------------------------------------------------------------------------
// Manettes / joysticks (gilrs, backend WGI RawGameController)
// ---------------------------------------------------------------------------

fn joystick_thread(settings: SettingsStore, tx: Sender<PttEvent>) {
    let mut gilrs = match Gilrs::new() {
        Ok(gilrs) => gilrs,
        Err(err) => {
            set_listener_error(&JOYSTICK_ERROR, Some(format!("Gilrs::new: {err}")));
            logging::event("ptt_joystick_init_failed");
            return;
        }
    };
    JOYSTICK_RUNNING.store(true, Ordering::Relaxed);
    set_listener_error(&JOYSTICK_ERROR, None);
    logging::detail("ptt joystick listener started");
    let mut active = false;
    loop {
        while let Some(event) = gilrs.next_event() {
            let Ok(spec) = parse_joystick_binding(&settings.get().voice_ptt_joystick) else {
                continue;
            };
            let name = gilrs.gamepad(event.id).name().to_string();
            if name != spec.device {
                continue;
            }
            match event.event {
                EventType::ButtonPressed(_, code) if code.into_u32() == spec.code && !active => {
                    active = true;
                    let _ = tx.blocking_send(PttEvent::Start);
                }
                EventType::ButtonReleased(_, code) if active && code.into_u32() == spec.code => {
                    active = false;
                    let _ = tx.blocking_send(PttEvent::Stop);
                }
                _ => {}
            }
        }
        std::thread::sleep(Duration::from_millis(5));
    }
}

pub fn spawn_joystick_listener(settings: SettingsStore, tx: Sender<PttEvent>) {
    std::thread::spawn(move || joystick_thread(settings, tx));
}

pub fn list_joysticks() -> Vec<String> {
    let Ok(gilrs) = Gilrs::new() else {
        return Vec::new();
    };
    gilrs
        .gamepads()
        .map(|(_, gamepad)| gamepad.name().to_string())
        .collect()
}

/// Capture le prochain bouton de manette pressé (10 s max) et renvoie le
/// binding « Nom du périphérique|code ».
pub fn capture_next_joystick_button() -> Result<String, String> {
    let mut gilrs = Gilrs::new().map_err(|_| "PTT_JOYSTICK_INIT_FAILED".to_string())?;
    let deadline = Instant::now() + CAPTURE_TIMEOUT;
    loop {
        while let Some(event) = gilrs.next_event() {
            if let EventType::ButtonPressed(_, code) = event.event {
                let name = gilrs.gamepad(event.id).name().to_string();
                return Ok(format_joystick_binding(&name, code.into_u32()));
            }
        }
        if Instant::now() >= deadline {
            return Err("PTT_CAPTURE_TIMEOUT".to_string());
        }
        std::thread::sleep(Duration::from_millis(5));
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_simple_and_modified_hotkeys() {
        let spec = parse_hotkey("V").expect("touche seule");
        assert_eq!(spec.key_vk, 0x56);
        assert!(!spec.ctrl && !spec.alt && !spec.shift && !spec.win);

        let spec = parse_hotkey("Ctrl+Shift+V").expect("combinaison");
        assert!(spec.ctrl && spec.shift && !spec.alt && !spec.win);
        assert_eq!(spec.key_vk, 0x56);

        let spec = parse_hotkey("ctrl+alt+f5").expect("casse et F-key");
        assert!(spec.ctrl && spec.alt);
        assert_eq!(spec.key_vk, 0x74); // F5 = 0x70 + 4

        let spec = parse_hotkey("Win+Space").expect("win+space");
        assert!(spec.win);
        assert_eq!(spec.key_vk, 0x20);
    }

    #[test]
    fn rejects_invalid_hotkeys() {
        assert_eq!(parse_hotkey(""), Err("PTT_HOTKEY_EMPTY"));
        assert_eq!(parse_hotkey("Ctrl+"), Err("PTT_HOTKEY_INVALID"));
        assert_eq!(parse_hotkey("Ctrl+Shift"), Err("PTT_HOTKEY_INVALID"));
        assert_eq!(parse_hotkey("A+B"), Err("PTT_HOTKEY_INVALID"));
        assert_eq!(parse_hotkey("Ctrl+Ctrl+V"), Err("PTT_HOTKEY_INVALID"));
        assert_eq!(parse_hotkey("Ctrl+NotAKey"), Err("PTT_HOTKEY_INVALID"));
        assert_eq!(parse_hotkey("F13"), Err("PTT_HOTKEY_INVALID"));
        assert_eq!(parse_hotkey("Ctrl++V"), Err("PTT_HOTKEY_INVALID"));
    }

    #[test]
    fn maps_key_names_to_vk_and_back() {
        assert_eq!(vk_for_key("A"), Some(0x41));
        assert_eq!(vk_for_key("Z"), Some(0x5A));
        assert_eq!(vk_for_key("0"), Some(0x30));
        assert_eq!(vk_for_key("9"), Some(0x39));
        assert_eq!(vk_for_key("F1"), Some(0x70));
        assert_eq!(vk_for_key("F12"), Some(0x7B));
        assert_eq!(vk_for_key("SPACE"), Some(0x20));
        assert_eq!(vk_for_key("ENTER"), Some(0x0D));
        assert_eq!(vk_for_key("UP"), Some(0x26));
        assert_eq!(vk_for_key("F13"), None);
        assert_eq!(vk_for_key("?"), None);

        assert_eq!(key_name_for_vk(0x41), "A");
        assert_eq!(key_name_for_vk(0x35), "5");
        assert_eq!(key_name_for_vk(0x70), "F1");
        assert_eq!(key_name_for_vk(0x7B), "F12");
        assert_eq!(key_name_for_vk(0x20), "Space");
        assert_eq!(key_name_for_vk(0x26), "Up");
    }

    #[test]
    fn parses_and_formats_joystick_bindings() {
        let spec = parse_joystick_binding("Throttle - HOTAS Warthog|12").expect("binding");
        assert_eq!(spec.device, "Throttle - HOTAS Warthog");
        assert_eq!(spec.code, 12);

        let formatted = format_joystick_binding("T-Rudder", 7);
        assert_eq!(formatted, "T-Rudder|7");
        let reparsed = parse_joystick_binding(&formatted).expect("roundtrip");
        assert_eq!(reparsed.device, "T-Rudder");
        assert_eq!(reparsed.code, 7);

        assert_eq!(parse_joystick_binding(""), Err("PTT_JOYSTICK_EMPTY"));
        assert_eq!(
            parse_joystick_binding("SansSeparateur"),
            Err("PTT_JOYSTICK_INVALID")
        );
        assert_eq!(parse_joystick_binding("|3"), Err("PTT_JOYSTICK_INVALID"));
        assert_eq!(
            parse_joystick_binding("Device|abc"),
            Err("PTT_JOYSTICK_INVALID")
        );
    }

    #[test]
    fn builds_canonical_capture_strings() {
        let mut pressed = HashSet::new();
        pressed.insert(VK_LCONTROL);
        pressed.insert(VK_RSHIFT);
        pressed.insert(0x56); // V
        assert_eq!(capture_combo_string(&pressed, 0x56), "Ctrl+Shift+V");

        let mut pressed = HashSet::new();
        pressed.insert(VK_LWIN);
        pressed.insert(0x20); // Space
        assert_eq!(capture_combo_string(&pressed, 0x20), "Win+Space");

        let pressed = HashSet::new();
        assert_eq!(capture_combo_string(&pressed, 0x41), "A");
    }

    #[test]
    fn detects_modifier_vks() {
        assert!(is_modifier_vk(VK_LCONTROL));
        assert!(is_modifier_vk(VK_RMENU));
        assert!(is_modifier_vk(VK_LWIN));
        assert!(!is_modifier_vk(0x56));
        assert!(!is_modifier_vk(0x20));
    }

    #[test]
    fn tracked_vks_cover_all_parseable_keys() {
        let tracked = tracked_vks();
        for name in [
            "A",
            "Z",
            "0",
            "9",
            "F1",
            "F12",
            "SPACE",
            "ENTER",
            "ESCAPE",
            "TAB",
            "BACKSPACE",
            "DELETE",
            "INSERT",
            "HOME",
            "END",
            "PAGEUP",
            "PAGEDOWN",
            "UP",
            "DOWN",
            "LEFT",
            "RIGHT",
        ] {
            let vk = vk_for_key(name).expect("touche reconnue");
            assert!(tracked.contains(&vk), "{name} (VK {vk}) doit être suivi");
        }
        for vk in [
            VK_SHIFT,
            VK_CONTROL,
            VK_MENU,
            VK_LSHIFT,
            VK_RSHIFT,
            VK_LCONTROL,
            VK_RCONTROL,
            VK_LMENU,
            VK_RMENU,
            VK_LWIN,
            VK_RWIN,
        ] {
            assert!(
                tracked.contains(&vk),
                "modificateur VK {vk} doit être suivi"
            );
        }
    }
}

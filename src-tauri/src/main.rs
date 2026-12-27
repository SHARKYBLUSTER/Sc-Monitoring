#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod audio;
mod commands;
mod context;
mod credentials;
mod logging;
mod mistral;
mod ptt;
mod settings;
mod snapshot;
mod state;
mod telemetry;
mod voice;
mod windows;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State, Window, WindowEvent};
use zeroize::Zeroizing;

use audio::{AudioDevices, PlaybackResult};
use credentials::{CredentialStore, MistralCredentialStore};
use mistral::{MistralClient, MistralModels, TtsVoiceInfo};
use settings::{Settings, SettingsStore};
use snapshot::MonitoringSnapshot;
use telemetry::TelemetryWorker;
use voice::{MicTest, VoiceCapture};
use windows::MonitorInfo;

#[derive(Serialize)]
struct CredentialState {
    configured: bool,
}

#[tauri::command]
fn get_snapshot(worker: State<'_, TelemetryWorker>) -> MonitoringSnapshot {
    worker.snapshot()
}

#[tauri::command]
fn get_settings(store: State<'_, SettingsStore>) -> Settings {
    store.get()
}

#[tauri::command]
fn save_settings(store: State<'_, SettingsStore>, settings: Settings) -> Result<Settings, String> {
    store.update_preferences(settings).map_err(str::to_string)
}

#[tauri::command]
fn get_monitors(window: Window) -> Result<Vec<MonitorInfo>, String> {
    windows::list_monitors(&window)
}

#[tauri::command]
fn place_window(
    window: Window,
    store: State<'_, SettingsStore>,
    monitor_id: String,
) -> Result<(), String> {
    windows::place_window(&window, &store, &monitor_id)
}

#[tauri::command]
fn get_credential_state(worker: State<'_, TelemetryWorker>) -> Result<CredentialState, String> {
    Ok(CredentialState {
        configured: worker.credential_configured()?,
    })
}

#[tauri::command]
fn set_passphrase(worker: State<'_, TelemetryWorker>, passphrase: String) -> Result<(), String> {
    worker.set_passphrase(passphrase)
}

#[tauri::command]
fn clear_passphrase(worker: State<'_, TelemetryWorker>) -> Result<(), String> {
    worker.clear_passphrase()
}

#[tauri::command]
async fn test_saved_passphrase(worker: State<'_, TelemetryWorker>) -> Result<(), String> {
    worker.inner().clone().test_saved_passphrase().await
}

#[tauri::command]
fn connect(worker: State<'_, TelemetryWorker>) {
    worker.connect();
}

#[tauri::command]
fn disconnect(worker: State<'_, TelemetryWorker>) {
    worker.disconnect();
}

#[tauri::command]
fn toggle_fullscreen(app: AppHandle) -> Result<(), String> {
    windows::toggle_fullscreen(&app)
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    windows::quit_app(&app);
}

#[tauri::command]
fn get_mistral_credential_state(
    store: State<'_, MistralCredentialStore>,
) -> Result<CredentialState, String> {
    Ok(CredentialState {
        configured: store.configured().map_err(str::to_string)?,
    })
}

#[tauri::command]
fn set_mistral_api_key(
    store: State<'_, MistralCredentialStore>,
    api_key: String,
) -> Result<(), String> {
    store.set(&api_key).map_err(str::to_string)
}

#[tauri::command]
fn clear_mistral_api_key(store: State<'_, MistralCredentialStore>) -> Result<(), String> {
    store.clear().map_err(str::to_string)
}

#[tauri::command]
async fn test_mistral_api_key(
    store: State<'_, MistralCredentialStore>,
    client: State<'_, MistralClient>,
    api_key: Option<String>,
) -> Result<(), String> {
    let ephemeral = api_key
        .as_deref()
        .map(str::trim)
        .filter(|key| !key.is_empty())
        .map(str::to_string);
    let key = match ephemeral {
        Some(key) => Zeroizing::new(key),
        None => store
            .get()
            .map_err(str::to_string)?
            .ok_or_else(|| "MISTRAL_API_KEY_MISSING".to_string())?,
    };
    let result = client.test_api_key(key.as_str()).await;
    match &result {
        Ok(()) => logging::event("mistral_key_test_ok"),
        Err(_) => logging::event("mistral_key_test_failed"),
    }
    result
}

#[tauri::command]
fn get_audio_devices() -> AudioDevices {
    audio::list_devices()
}

#[tauri::command]
async fn test_microphone(settings: State<'_, SettingsStore>) -> Result<MicTest, String> {
    let device = settings.get().voice_input_device;
    tokio::task::spawn_blocking(move || voice::test_microphone(device.as_deref()))
        .await
        .map_err(|_| "VOICE_STREAM_ERROR".to_string())?
        .map_err(str::to_string)
}

#[tauri::command]
fn get_joysticks() -> Vec<String> {
    ptt::list_joysticks()
}

#[tauri::command]
fn get_ptt_status() -> ptt::PttStatus {
    ptt::ptt_status()
}

#[tauri::command]
async fn get_mistral_models(
    store: State<'_, MistralCredentialStore>,
    client: State<'_, MistralClient>,
) -> Result<MistralModels, String> {
    let api_key = store
        .get()
        .map_err(str::to_string)?
        .ok_or_else(|| "MISTRAL_API_KEY_MISSING".to_string())?;
    client.list_models(api_key.as_str()).await
}

#[tauri::command]
async fn get_mistral_voices(
    store: State<'_, MistralCredentialStore>,
    client: State<'_, MistralClient>,
) -> Result<Vec<TtsVoiceInfo>, String> {
    let api_key = store
        .get()
        .map_err(str::to_string)?
        .ok_or_else(|| "MISTRAL_API_KEY_MISSING".to_string())?;
    client.list_voices(api_key.as_str()).await
}

#[tauri::command]
async fn capture_next_hotkey() -> Result<String, String> {
    tokio::task::spawn_blocking(ptt::capture_next_hotkey)
        .await
        .map_err(|_| "PTT_CAPTURE_ERROR".to_string())?
}

#[tauri::command]
async fn capture_next_joystick_button() -> Result<String, String> {
    tokio::task::spawn_blocking(ptt::capture_next_joystick_button)
        .await
        .map_err(|_| "PTT_CAPTURE_ERROR".to_string())?
}

#[tauri::command]
fn start_voice_capture(
    app: AppHandle,
    capture: State<'_, VoiceCapture>,
    settings: State<'_, SettingsStore>,
) -> Result<(), String> {
    let device = settings.get().voice_input_device;
    capture
        .start(device)
        .map_err(str::to_string)
        .inspect_err(|code| {
            ptt::emit_payload(&app, false, code.clone(), None);
        })?;
    let _ = app.emit("voice-capturing", true);
    Ok(())
}

#[tauri::command]
async fn stop_voice_capture(
    app: AppHandle,
    capture: State<'_, VoiceCapture>,
    store: State<'_, MistralCredentialStore>,
    game_credentials: State<'_, CredentialStore>,
    settings: State<'_, SettingsStore>,
    client: State<'_, MistralClient>,
) -> Result<ptt::VoiceResultPayload, String> {
    let _ = app.emit("voice-capturing", false);
    let capture = capture.inner().clone();
    let wav = tokio::task::spawn_blocking(move || capture.stop())
        .await
        .map_err(|_| "VOICE_STREAM_ERROR".to_string())?
        .map_err(str::to_string)?;
    Ok(ptt::process_capture(
        &app,
        store.inner(),
        game_credentials.inner(),
        settings.inner(),
        client.inner(),
        wav,
    )
    .await)
}

#[tauri::command]
async fn speak_text(
    text: String,
    store: State<'_, MistralCredentialStore>,
    settings: State<'_, SettingsStore>,
    client: State<'_, MistralClient>,
) -> Result<PlaybackResult, String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err("MISTRAL_SPEECH_EMPTY".to_string());
    }
    if trimmed.len() > 500 {
        return Err("MISTRAL_SPEECH_TOO_LONG".to_string());
    }
    let api_key = store
        .get()
        .map_err(str::to_string)?
        .ok_or_else(|| "MISTRAL_API_KEY_MISSING".to_string())?;
    let current = settings.get();
    let speech = client
        .speak(
            api_key.as_str(),
            &current.tts_model,
            &current.tts_voice_id,
            trimmed,
        )
        .await?;
    let mime = mistral::sniff_audio_mime(&speech.bytes).to_string();
    let content_type = speech.content_type.clone();
    let output_device = current.voice_output_device;
    tokio::task::spawn_blocking(move || {
        audio::play_audio(speech.bytes, output_device.as_deref(), &mime, &content_type)
    })
    .await
    .map_err(|_| "AUDIO_STREAM_ERROR".to_string())?
}

fn app_error(code: impl Into<String>) -> std::io::Error {
    std::io::Error::new(std::io::ErrorKind::InvalidData, code.into())
}

fn main() {
    let no_auto_connect = std::env::args().any(|arg| arg == "--no-auto-connect");
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let _ = windows::show_main(app);
        }))
        .setup(move |app| {
            let config_dir = app
                .path()
                .app_config_dir()
                .map_err(|_| app_error("SETTINGS_PATH_INVALID"))?;
            let store = SettingsStore::load(config_dir.join("settings.json")).map_err(app_error)?;
            let worker = TelemetryWorker::new(store.clone(), CredentialStore);
            let voice_capture = VoiceCapture::default();
            let mistral_client = MistralClient::new();
            app.manage(store.clone());
            app.manage(worker.clone());
            app.manage(MistralCredentialStore);
            app.manage(mistral_client.clone());
            app.manage(voice_capture.clone());

            // Push-to-talk global : dispatcher + hook clavier + thread manette.
            let ptt_tx = ptt::spawn_dispatcher(ptt::PttContext {
                app: app.handle().clone(),
                capture: voice_capture.clone(),
                credentials: MistralCredentialStore,
                game_credentials: CredentialStore,
                settings: store.clone(),
                client: mistral_client.clone(),
            });
            ptt::spawn_keyboard_listener(store.clone(), ptt_tx.clone());
            ptt::spawn_joystick_listener(store.clone(), ptt_tx);

            let webview_window = app
                .get_webview_window("main")
                .ok_or_else(|| app_error("WINDOW_NOT_FOUND"))?;
            let window = webview_window.as_ref().window();
            windows::apply_initial_placement(&window, &store).map_err(app_error)?;
            windows::create_tray(app.handle(), worker.clone()).map_err(app_error)?;

            let settings = store.get();
            if settings.start_fullscreen {
                window
                    .set_fullscreen(true)
                    .map_err(|_| app_error("WINDOW_FULLSCREEN_ERROR"))?;
            }
            if settings.start_minimized {
                window.hide().map_err(|_| app_error("WINDOW_HIDE_ERROR"))?;
            }
            if no_auto_connect {
                logging::event("auto_connect_disabled");
            } else if settings.auto_connect {
                worker.connect();
            }
            logging::event("application_started");
            Ok(())
        })
        .on_window_event(|window, event| {
            let app = window.app_handle();
            match event {
                WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                    windows::remember_placement(window, &app.state::<SettingsStore>());
                }
                WindowEvent::ScaleFactorChanged { .. } => {
                    windows::handle_scale_factor_changed(window, &app.state::<SettingsStore>());
                }
                WindowEvent::CloseRequested { api, .. } => {
                    windows::remember_placement(window, &app.state::<SettingsStore>());
                    if app.state::<SettingsStore>().get().minimize_to_tray {
                        api.prevent_close();
                        let _ = windows::hide_main(app);
                    } else {
                        if let Err(code) = app.state::<SettingsStore>().persist() {
                            logging::event(code);
                        }
                        app.state::<TelemetryWorker>().shutdown();
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            get_settings,
            save_settings,
            get_monitors,
            place_window,
            get_credential_state,
            set_passphrase,
            clear_passphrase,
            test_saved_passphrase,
            connect,
            disconnect,
            toggle_fullscreen,
            quit_app,
            get_mistral_credential_state,
            set_mistral_api_key,
            clear_mistral_api_key,
            test_mistral_api_key,
            start_voice_capture,
            stop_voice_capture,
            speak_text,
            get_audio_devices,
            test_microphone,
            get_joysticks,
            capture_next_hotkey,
            capture_next_joystick_button,
            get_ptt_status,
            get_mistral_models,
            get_mistral_voices,
        ])
        .build(tauri::generate_context!())
        .expect("failed to build SC Monitoring")
        .run(|_app, _event| {});
}

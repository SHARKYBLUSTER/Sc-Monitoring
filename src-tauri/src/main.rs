#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod context;
mod credentials;
mod logging;
mod settings;
mod snapshot;
mod state;
mod telemetry;
mod windows;

use serde::Serialize;
use tauri::{AppHandle, Manager, State, Window, WindowEvent};

use credentials::CredentialStore;
use settings::{Settings, SettingsStore};
use snapshot::MonitoringSnapshot;
use telemetry::TelemetryWorker;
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
            app.manage(store.clone());
            app.manage(worker.clone());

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
        ])
        .build(tauri::generate_context!())
        .expect("failed to build SC Monitoring")
        .run(|_app, _event| {});
}

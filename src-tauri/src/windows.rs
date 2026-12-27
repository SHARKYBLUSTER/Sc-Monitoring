use std::time::Duration;

use serde::Serialize;
use tauri::{
    image::Image,
    menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder},
    tray::TrayIconBuilder,
    AppHandle, Emitter, EventTarget, Manager, PhysicalPosition, PhysicalSize, Window,
};

use crate::{
    logging,
    settings::{Settings, SettingsStore, MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH},
    snapshot::{ConnectionStatus, Freshness, MonitoringSnapshot},
    telemetry::TelemetryWorker,
};

#[derive(Clone, Debug, Serialize)]
pub struct MonitorInfo {
    pub id: String,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub work_x: i32,
    pub work_y: i32,
    pub work_width: u32,
    pub work_height: u32,
    pub scale_factor: f64,
    pub is_primary: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct WorkArea {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

impl WorkArea {
    fn from_monitor(monitor: &tauri::Monitor) -> Self {
        let area = monitor.work_area();
        Self {
            x: area.position.x,
            y: area.position.y,
            width: area.size.width,
            height: area.size.height,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Geometry {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

fn monitor_id(monitor: &tauri::Monitor) -> String {
    monitor
        .name()
        .cloned()
        .unwrap_or_else(|| format!("monitor-{}-{}", monitor.position().x, monitor.position().y))
}

fn same_monitor(left: &tauri::Monitor, right: &tauri::Monitor) -> bool {
    monitor_id(left) == monitor_id(right)
        && left.position().x == right.position().x
        && left.position().y == right.position().y
}

pub fn list_monitors(window: &Window) -> Result<Vec<MonitorInfo>, String> {
    let primary = window.primary_monitor().map_err(|_| "MONITOR_READ_ERROR")?;
    let mut monitors = window
        .available_monitors()
        .map_err(|_| "MONITOR_READ_ERROR")?;
    monitors.sort_by_key(|monitor| (monitor.position().x, monitor.position().y));
    Ok(monitors
        .iter()
        .enumerate()
        .map(|(index, monitor)| {
            let work_area = monitor.work_area();
            MonitorInfo {
                id: monitor_id(monitor),
                name: monitor
                    .name()
                    .cloned()
                    .unwrap_or_else(|| format!("Écran {}", index + 1)),
                x: monitor.position().x,
                y: monitor.position().y,
                width: monitor.size().width,
                height: monitor.size().height,
                work_x: work_area.position.x,
                work_y: work_area.position.y,
                work_width: work_area.size.width,
                work_height: work_area.size.height,
                scale_factor: monitor.scale_factor(),
                is_primary: primary
                    .as_ref()
                    .is_some_and(|primary| same_monitor(primary, monitor)),
            }
        })
        .collect())
}

fn to_i32(value: i64) -> i32 {
    value.clamp(i32::MIN as i64, i32::MAX as i64) as i32
}

fn fitted_dimension(requested: u32, available: u32) -> u32 {
    requested.max(1).min(available.max(1))
}

fn clamp_coordinate(position: i32, size: u32, start: i32, extent: u32) -> i32 {
    let available = extent.max(1);
    let size = size.min(available) as i64;
    let start = start as i64;
    let end = start + available as i64 - size;
    to_i32((position as i64).clamp(start, end))
}

fn constrain_geometry(requested: Geometry, area: WorkArea) -> Geometry {
    let width = fitted_dimension(requested.width, area.width);
    let height = fitted_dimension(requested.height, area.height);
    Geometry {
        x: clamp_coordinate(requested.x, width, area.x, area.width),
        y: clamp_coordinate(requested.y, height, area.y, area.height),
        width,
        height,
    }
}

fn centered_geometry(width: u32, height: u32, area: WorkArea) -> Geometry {
    let width = fitted_dimension(width, area.width);
    let height = fitted_dimension(height, area.height);
    Geometry {
        x: to_i32(area.x as i64 + (area.width.max(1) as i64 - width as i64) / 2),
        y: to_i32(area.y as i64 + (area.height.max(1) as i64 - height as i64) / 2),
        width,
        height,
    }
}

fn restored_geometry(settings: &Settings, area: WorkArea) -> Geometry {
    match (settings.window_x, settings.window_y) {
        (Some(x), Some(y)) => constrain_geometry(
            Geometry {
                x,
                y,
                width: settings.window_width,
                height: settings.window_height,
            },
            area,
        ),
        _ => centered_geometry(settings.window_width, settings.window_height, area),
    }
}

fn monitor_contains_center(monitor: &tauri::Monitor, geometry: &Geometry) -> bool {
    let center_x = geometry.x as i64 + geometry.width as i64 / 2;
    let center_y = geometry.y as i64 + geometry.height as i64 / 2;
    let position = monitor.position();
    let size = monitor.size();
    center_x >= position.x as i64
        && center_x < position.x as i64 + size.width as i64
        && center_y >= position.y as i64
        && center_y < position.y as i64 + size.height as i64
}

fn saved_monitor<'a>(
    monitors: &'a [tauri::Monitor],
    settings: &Settings,
) -> Option<&'a tauri::Monitor> {
    let (Some(x), Some(y)) = (settings.window_x, settings.window_y) else {
        return None;
    };
    let requested = Geometry {
        x,
        y,
        width: settings.window_width,
        height: settings.window_height,
    };
    monitors
        .iter()
        .find(|monitor| monitor_contains_center(monitor, &requested))
}

fn set_physical_minimum(window: &Window) -> Result<(), String> {
    window
        .set_min_size(Some(PhysicalSize::new(MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT)))
        .map_err(|_| "WINDOW_MIN_SIZE_ERROR")?;
    Ok(())
}

pub fn apply_initial_placement(window: &Window, store: &SettingsStore) -> Result<(), String> {
    set_physical_minimum(window)?;
    let settings = store.get();
    let monitors = window
        .available_monitors()
        .map_err(|_| "MONITOR_READ_ERROR")?;
    let saved = saved_monitor(&monitors, &settings);
    let selected = settings.selected_monitor.as_ref().and_then(|selected| {
        monitors
            .iter()
            .find(|monitor| monitor_id(monitor) == *selected)
    });
    if settings.selected_monitor.is_some() && selected.is_none() {
        logging::event("MONITOR_FALLBACK");
    }
    let current = window.current_monitor().ok().flatten();
    let primary = window.primary_monitor().map_err(|_| "MONITOR_READ_ERROR")?;
    let target = saved
        .or(selected)
        .or(current.as_ref())
        .or(primary.as_ref())
        .or_else(|| monitors.first())
        .ok_or_else(|| "MONITOR_NOT_FOUND".to_string())?;
    let geometry = restored_geometry(&settings, WorkArea::from_monitor(target));
    window
        .set_size(PhysicalSize::new(geometry.width, geometry.height))
        .map_err(|_| "WINDOW_RESIZE_ERROR")?;
    window
        .set_position(PhysicalPosition::new(geometry.x, geometry.y))
        .map_err(|_| "WINDOW_MOVE_ERROR")?;
    store.remember_placement(
        Some(monitor_id(target)),
        geometry.x,
        geometry.y,
        geometry.width,
        geometry.height,
    );
    Ok(())
}

fn leave_special_modes(window: &Window) -> Result<(), String> {
    if window.is_fullscreen().map_err(|_| "WINDOW_STATE_ERROR")? {
        window
            .set_fullscreen(false)
            .map_err(|_| "WINDOW_FULLSCREEN_ERROR")?;
    }
    if window.is_maximized().map_err(|_| "WINDOW_STATE_ERROR")? {
        window.unmaximize().map_err(|_| "WINDOW_MAXIMIZE_ERROR")?;
    }
    Ok(())
}

pub fn place_window(
    window: &Window,
    store: &SettingsStore,
    requested_id: &str,
) -> Result<(), String> {
    leave_special_modes(window)?;
    set_physical_minimum(window)?;
    let monitors = window
        .available_monitors()
        .map_err(|_| "MONITOR_READ_ERROR")?;
    let monitor = monitors
        .iter()
        .find(|monitor| monitor_id(monitor) == requested_id)
        .ok_or_else(|| "MONITOR_NOT_FOUND".to_string())?;
    let settings = store.get();
    let geometry = centered_geometry(
        settings.window_width,
        settings.window_height,
        WorkArea::from_monitor(monitor),
    );
    let mut next = settings;
    next.selected_monitor = Some(monitor_id(monitor));
    next.window_x = Some(geometry.x);
    next.window_y = Some(geometry.y);
    next.window_width = geometry.width;
    next.window_height = geometry.height;
    next.validate().map_err(str::to_string)?;
    window
        .set_size(PhysicalSize::new(geometry.width, geometry.height))
        .map_err(|_| "WINDOW_RESIZE_ERROR")?;
    window
        .set_position(PhysicalPosition::new(geometry.x, geometry.y))
        .map_err(|_| "WINDOW_MOVE_ERROR")?;
    store.update(next).map_err(str::to_string)?;
    Ok(())
}

fn has_special_size(window: &Window) -> bool {
    !matches!(window.is_fullscreen(), Ok(false)) || !matches!(window.is_maximized(), Ok(false))
}

fn can_remember_placement(window: &Window) -> bool {
    !has_special_size(window) && matches!(window.is_minimized(), Ok(false))
}

pub fn remember_placement(window: &Window, store: &SettingsStore) {
    if !can_remember_placement(window) {
        return;
    }
    let (Ok(position), Ok(size)) = (window.outer_position(), window.outer_size()) else {
        return;
    };
    let current_monitor = window
        .current_monitor()
        .ok()
        .flatten()
        .map(|monitor| monitor_id(&monitor));
    store.remember_placement(
        current_monitor,
        position.x,
        position.y,
        size.width,
        size.height,
    );
}

fn constrain_current_placement(window: &Window, store: &SettingsStore) -> Result<(), String> {
    set_physical_minimum(window)?;
    let position = window.outer_position().map_err(|_| "WINDOW_READ_ERROR")?;
    let size = window.outer_size().map_err(|_| "WINDOW_READ_ERROR")?;
    let requested = Geometry {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
    };
    let monitors = window
        .available_monitors()
        .map_err(|_| "MONITOR_READ_ERROR")?;
    let centered = monitors
        .iter()
        .find(|monitor| monitor_contains_center(monitor, &requested));
    let current = window.current_monitor().ok().flatten();
    let primary = window.primary_monitor().map_err(|_| "MONITOR_READ_ERROR")?;
    let target = centered
        .or(current.as_ref())
        .or(primary.as_ref())
        .or_else(|| monitors.first())
        .ok_or_else(|| "MONITOR_NOT_FOUND".to_string())?;
    let geometry = constrain_geometry(requested, WorkArea::from_monitor(target));
    if geometry.width != requested.width || geometry.height != requested.height {
        window
            .set_size(PhysicalSize::new(geometry.width, geometry.height))
            .map_err(|_| "WINDOW_RESIZE_ERROR")?;
    }
    if geometry.x != requested.x || geometry.y != requested.y {
        window
            .set_position(PhysicalPosition::new(geometry.x, geometry.y))
            .map_err(|_| "WINDOW_MOVE_ERROR")?;
    }
    store.remember_placement(
        Some(monitor_id(target)),
        geometry.x,
        geometry.y,
        geometry.width,
        geometry.height,
    );
    Ok(())
}

pub fn handle_scale_factor_changed(window: &Window, store: &SettingsStore) {
    if !can_remember_placement(window) {
        return;
    }
    if constrain_current_placement(window, store).is_err() {
        logging::event("WINDOW_PLACEMENT_ERROR");
    }
}

fn main_window(app: &AppHandle) -> Result<Window, String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "WINDOW_NOT_FOUND".to_string())?;
    Ok(window.as_ref().window())
}

pub fn show_main(app: &AppHandle) -> Result<(), String> {
    let window = main_window(app)?;
    window.show().map_err(|_| "WINDOW_SHOW_ERROR")?;
    window.unminimize().map_err(|_| "WINDOW_SHOW_ERROR")?;
    if !has_special_size(&window) {
        apply_initial_placement(&window, &app.state::<SettingsStore>())?;
    }
    window.set_focus().map_err(|_| "WINDOW_FOCUS_ERROR")?;
    Ok(())
}

pub fn hide_main(app: &AppHandle) -> Result<(), String> {
    let window = main_window(app)?;
    remember_placement(&window, &app.state::<SettingsStore>());
    let persist_result = app.state::<SettingsStore>().persist();
    if let Err(code) = persist_result {
        logging::event(code);
    }
    let persist_result = persist_result.map_err(str::to_string);
    window.hide().map_err(|_| "WINDOW_HIDE_ERROR")?;
    persist_result
}

pub fn toggle_fullscreen(app: &AppHandle) -> Result<(), String> {
    let window = main_window(app)?;
    let enable = !window.is_fullscreen().map_err(|_| "WINDOW_STATE_ERROR")?;
    if enable {
        show_main(app)?;
        if window.is_maximized().map_err(|_| "WINDOW_STATE_ERROR")? {
            window.unmaximize().map_err(|_| "WINDOW_MAXIMIZE_ERROR")?;
            apply_initial_placement(&window, &app.state::<SettingsStore>())?;
        }
        remember_placement(&window, &app.state::<SettingsStore>());
        window
            .set_fullscreen(true)
            .map_err(|_| "WINDOW_FULLSCREEN_ERROR")?;
    } else {
        let was_visible = window.is_visible().map_err(|_| "WINDOW_STATE_ERROR")?;
        let was_minimized = window.is_minimized().map_err(|_| "WINDOW_STATE_ERROR")?;
        window
            .set_fullscreen(false)
            .map_err(|_| "WINDOW_FULLSCREEN_ERROR")?;
        if window.is_maximized().map_err(|_| "WINDOW_STATE_ERROR")? {
            window.unmaximize().map_err(|_| "WINDOW_MAXIMIZE_ERROR")?;
        }
        apply_initial_placement(&window, &app.state::<SettingsStore>())?;
        if was_visible {
            if !was_minimized {
                window.set_focus().map_err(|_| "WINDOW_FOCUS_ERROR")?;
            }
        } else {
            window.hide().map_err(|_| "WINDOW_HIDE_ERROR")?;
        }
    }
    Ok(())
}

pub fn quit_app(app: &AppHandle) {
    if let Ok(window) = main_window(app) {
        remember_placement(&window, &app.state::<SettingsStore>());
    }
    if let Err(code) = app.state::<SettingsStore>().persist() {
        logging::event(code);
    }
    app.state::<TelemetryWorker>().shutdown();
    app.exit(0);
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum TrayState {
    Offline,
    Connected,
    Alert,
}

impl TrayState {
    fn from_snapshot(snapshot: &MonitoringSnapshot) -> Self {
        if !snapshot.alerts.is_empty()
            || matches!(
                snapshot.connection,
                ConnectionStatus::AuthRequired | ConnectionStatus::Error
            )
        {
            Self::Alert
        } else if snapshot.connection == ConnectionStatus::Connected
            && snapshot.freshness == Freshness::Fresh
        {
            Self::Connected
        } else {
            Self::Offline
        }
    }

    fn bytes(self) -> &'static [u8] {
        match self {
            Self::Offline => include_bytes!("../icons/tray-offline.png"),
            Self::Connected => include_bytes!("../icons/tray-connected.png"),
            Self::Alert => include_bytes!("../icons/tray-alert.png"),
        }
    }
}

const VIEW_ITEMS: &[(&str, &str)] = &[
    ("auto", "Suivi automatique"),
    ("status", "Connexion"),
    ("actor", "A pied"),
    ("quantum", "Navigation quantique"),
    ("pilot", "Scanning"),
    ("combat", "Combat"),
    ("settings", "Réglages"),
];

fn requested_view(event_id: &str) -> Option<&str> {
    let view = event_id.strip_prefix("view:")?;
    VIEW_ITEMS
        .iter()
        .any(|(candidate, _)| *candidate == view)
        .then_some(view)
}

pub fn create_tray(app: &AppHandle, worker: TelemetryWorker) -> Result<(), String> {
    let show = MenuItemBuilder::with_id("show", "Afficher")
        .build(app)
        .map_err(|_| "TRAY_MENU_ERROR")?;
    let hide = MenuItemBuilder::with_id("hide", "Réduire")
        .build(app)
        .map_err(|_| "TRAY_MENU_ERROR")?;
    let fullscreen = MenuItemBuilder::with_id("toggle-fullscreen", "Basculer le plein écran")
        .build(app)
        .map_err(|_| "TRAY_MENU_ERROR")?;
    let quit = MenuItemBuilder::with_id("quit", "Quitter")
        .build(app)
        .map_err(|_| "TRAY_MENU_ERROR")?;
    let mut views = SubmenuBuilder::new(app, "Vues");
    for (id, label) in VIEW_ITEMS {
        views = views.text(format!("view:{id}"), *label);
    }
    let views = views.build().map_err(|_| "TRAY_MENU_ERROR")?;
    let menu = MenuBuilder::new(app)
        .item(&views)
        .separator()
        .items(&[&show, &hide, &fullscreen])
        .separator()
        .item(&quit)
        .build()
        .map_err(|_| "TRAY_MENU_ERROR")?;
    let icon = Image::from_bytes(TrayState::Offline.bytes()).map_err(|_| "TRAY_ICON_ERROR")?;
    let tray = TrayIconBuilder::with_id("main-tray")
        .icon(icon)
        .tooltip("SC Monitoring — lecture seule")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if show_main(app).is_err() {
                    logging::event("WINDOW_SHOW_ERROR");
                }
            }
            "hide" => {
                let _ = hide_main(app);
            }
            "toggle-fullscreen" => {
                if toggle_fullscreen(app).is_err() {
                    logging::event("WINDOW_FULLSCREEN_ERROR");
                }
            }
            "quit" => quit_app(app),
            _ => {
                if let Some(view) = requested_view(event.id.as_ref()) {
                    match show_main(app) {
                        Ok(()) => {
                            if app
                                .emit_to(EventTarget::window("main"), "view-requested", view)
                                .is_err()
                            {
                                logging::event("VIEW_EVENT_ERROR");
                            }
                        }
                        Err(_) => logging::event("WINDOW_SHOW_ERROR"),
                    }
                }
            }
        })
        .build(app)
        .map_err(|_| "TRAY_ICON_ERROR")?;

    tauri::async_runtime::spawn(async move {
        let mut previous = None;
        loop {
            let next = TrayState::from_snapshot(&worker.snapshot());
            if previous != Some(next) {
                match Image::from_bytes(next.bytes()) {
                    Ok(icon) => {
                        if tray.set_icon(Some(icon)).is_err() {
                            logging::event("TRAY_ICON_ERROR");
                        }
                    }
                    Err(_) => logging::event("TRAY_ICON_ERROR"),
                }
                previous = Some(next);
            }
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::snapshot::empty_snapshot;

    #[test]
    fn tray_state_distinguishes_connection_freshness_and_alerts() {
        let mut snapshot = empty_snapshot(ConnectionStatus::Offline, None, 0);
        assert_eq!(TrayState::from_snapshot(&snapshot), TrayState::Offline);
        snapshot.connection = ConnectionStatus::Connected;
        snapshot.freshness = Freshness::Fresh;
        assert_eq!(TrayState::from_snapshot(&snapshot), TrayState::Connected);
        snapshot.freshness = Freshness::Stale;
        assert_eq!(TrayState::from_snapshot(&snapshot), TrayState::Offline);
        snapshot.connection = ConnectionStatus::AuthRequired;
        assert_eq!(TrayState::from_snapshot(&snapshot), TrayState::Alert);
    }

    #[test]
    fn tray_views_are_strictly_allowlisted() {
        assert_eq!(
            VIEW_ITEMS
                .iter()
                .find(|(id, _)| *id == "pilot")
                .map(|(_, label)| *label),
            Some("Scanning")
        );
        for (id, _) in VIEW_ITEMS {
            assert_eq!(requested_view(&format!("view:{id}")), Some(*id));
        }
        assert_eq!(
            VIEW_ITEMS
                .iter()
                .find(|(id, _)| *id == "combat")
                .map(|(_, label)| *label),
            Some("Combat")
        );
        assert_eq!(requested_view("view:turret"), None);
        assert_eq!(requested_view("view:crew"), None);
        assert_eq!(requested_view("view:unknown"), None);
        assert_eq!(requested_view("trigger-game-action"), None);
        assert_eq!(requested_view("view:../settings"), None);
    }

    #[test]
    fn centers_a_window_inside_a_negative_origin_work_area() {
        let area = WorkArea {
            x: 635,
            y: -1080,
            width: 1920,
            height: 1040,
        };
        assert_eq!(
            centered_geometry(1280, 760, area),
            Geometry {
                x: 955,
                y: -940,
                width: 1280,
                height: 760,
            }
        );
    }

    #[test]
    fn fits_and_clamps_a_saved_window_to_the_small_monitor() {
        let settings = Settings {
            window_x: Some(2000),
            window_y: Some(100),
            ..Settings::default()
        };
        let area = WorkArea {
            x: 2560,
            y: 899,
            width: 1024,
            height: 560,
        };
        assert_eq!(
            restored_geometry(&settings, area),
            Geometry {
                x: 2560,
                y: 899,
                width: 1024,
                height: 560,
            }
        );
    }

    #[test]
    fn preserves_a_valid_negative_origin_placement() {
        let settings = Settings {
            window_x: Some(700),
            window_y: Some(-1000),
            ..Settings::default()
        };
        let area = WorkArea {
            x: 635,
            y: -1080,
            width: 1920,
            height: 1040,
        };
        assert_eq!(
            restored_geometry(&settings, area),
            Geometry {
                x: 700,
                y: -1000,
                width: 1280,
                height: 760,
            }
        );
    }

    #[test]
    fn clamps_the_far_edges_without_overflowing_coordinates() {
        let area = WorkArea {
            x: -1920,
            y: -100,
            width: 1920,
            height: 1040,
        };
        assert_eq!(
            constrain_geometry(
                Geometry {
                    x: 0,
                    y: 0,
                    width: 1280,
                    height: 760,
                },
                area,
            ),
            Geometry {
                x: -1280,
                y: 0,
                width: 1280,
                height: 760,
            }
        );
    }
}

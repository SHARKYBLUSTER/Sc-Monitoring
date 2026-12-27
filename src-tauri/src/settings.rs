use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard, PoisonError},
};

use serde::{Deserialize, Serialize};

pub const MIN_WINDOW_WIDTH: u32 = 800;
pub const MIN_WINDOW_HEIGHT: u32 = 500;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Settings {
    pub polling_hz: u8,
    pub auto_connect: bool,
    pub start_minimized: bool,
    pub start_fullscreen: bool,
    pub minimize_to_tray: bool,
    pub reconnect: bool,
    pub alert_warning_ratio: f64,
    pub alert_critical_ratio: f64,
    pub alert_hold_seconds: f64,
    pub selected_monitor: Option<String>,
    pub window_x: Option<i32>,
    pub window_y: Option<i32>,
    pub window_width: u32,
    pub window_height: u32,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            polling_hz: 5,
            auto_connect: true,
            start_minimized: false,
            start_fullscreen: false,
            minimize_to_tray: true,
            reconnect: true,
            alert_warning_ratio: 0.25,
            alert_critical_ratio: 0.10,
            alert_hold_seconds: 1.0,
            selected_monitor: None,
            window_x: None,
            window_y: None,
            window_width: 1280,
            window_height: 760,
        }
    }
}

impl Settings {
    pub fn validate(&self) -> Result<(), &'static str> {
        if self.start_minimized && self.start_fullscreen {
            return Err("STARTUP_MODE_INVALID");
        }
        if !matches!(self.polling_hz, 2 | 5 | 10) {
            return Err("POLLING_HZ_INVALID");
        }
        if !self.alert_warning_ratio.is_finite()
            || !self.alert_critical_ratio.is_finite()
            || self.alert_critical_ratio < 0.0
            || self.alert_critical_ratio >= self.alert_warning_ratio
            || self.alert_warning_ratio > 1.0
        {
            return Err("ALERT_THRESHOLDS_INVALID");
        }
        if !self.alert_hold_seconds.is_finite() || !(0.0..=5.0).contains(&self.alert_hold_seconds) {
            return Err("ALERT_HOLD_INVALID");
        }
        if self.window_width < MIN_WINDOW_WIDTH || self.window_height < MIN_WINDOW_HEIGHT {
            return Err("WINDOW_SIZE_INVALID");
        }
        if self
            .selected_monitor
            .as_ref()
            .is_some_and(|monitor| monitor.len() > 256)
        {
            return Err("MONITOR_ID_INVALID");
        }
        Ok(())
    }
}

struct SettingsInner {
    value: Mutex<Settings>,
    path: PathBuf,
}

#[derive(Clone)]
pub struct SettingsStore {
    inner: Arc<SettingsInner>,
}

impl SettingsStore {
    pub fn load(path: PathBuf) -> Result<Self, &'static str> {
        let value = match fs::read_to_string(&path) {
            Ok(content) => {
                serde_json::from_str::<Settings>(&content).map_err(|_| "SETTINGS_READ_ERROR")?
            }
            Err(error) if error.kind() == ErrorKind::NotFound => Settings::default(),
            Err(_) => return Err("SETTINGS_READ_ERROR"),
        };
        value.validate()?;
        Ok(Self {
            inner: Arc::new(SettingsInner {
                value: Mutex::new(value),
                path,
            }),
        })
    }

    fn lock(&self) -> MutexGuard<'_, Settings> {
        self.inner
            .value
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    pub fn get(&self) -> Settings {
        self.lock().clone()
    }

    pub fn update(&self, next: Settings) -> Result<Settings, &'static str> {
        next.validate()?;
        write_atomic(&self.inner.path, &next)?;
        *self.lock() = next.clone();
        Ok(next)
    }

    pub fn update_preferences(&self, mut next: Settings) -> Result<Settings, &'static str> {
        let current = self.get();
        next.selected_monitor = current.selected_monitor;
        next.window_x = current.window_x;
        next.window_y = current.window_y;
        next.window_width = current.window_width;
        next.window_height = current.window_height;
        self.update(next)
    }

    pub fn remember_placement(
        &self,
        monitor_id: Option<String>,
        x: i32,
        y: i32,
        width: u32,
        height: u32,
    ) {
        let mut current = self.lock();
        if monitor_id.is_some() {
            current.selected_monitor = monitor_id;
        }
        current.window_x = Some(x);
        current.window_y = Some(y);
        if width >= MIN_WINDOW_WIDTH && height >= MIN_WINDOW_HEIGHT {
            current.window_width = width;
            current.window_height = height;
        }
    }

    pub fn persist(&self) -> Result<(), &'static str> {
        let current = self.get();
        current.validate()?;
        write_atomic(&self.inner.path, &current)
    }
}

fn write_atomic(path: &Path, settings: &Settings) -> Result<(), &'static str> {
    let parent = path.parent().ok_or("SETTINGS_PATH_INVALID")?;
    fs::create_dir_all(parent).map_err(|_| "SETTINGS_WRITE_ERROR")?;
    let content = serde_json::to_vec_pretty(settings).map_err(|_| "SETTINGS_WRITE_ERROR")?;
    let temporary = path.with_extension("json.tmp");
    fs::write(&temporary, content).map_err(|_| "SETTINGS_WRITE_ERROR")?;
    fs::rename(&temporary, path).map_err(|_| "SETTINGS_WRITE_ERROR")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temporary_path() -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock")
            .as_nanos();
        std::env::temp_dir()
            .join(format!("sc-monitoring-{}-{nonce}", std::process::id()))
            .join("settings.json")
    }

    #[test]
    fn defaults_match_the_frontend_contract() {
        let settings = Settings::default();
        assert_eq!(settings.polling_hz, 5);
        assert_eq!(settings.alert_warning_ratio, 0.25);
        assert_eq!(settings.alert_critical_ratio, 0.10);
        assert!(!settings.start_fullscreen);
        assert!(settings.validate().is_ok());
    }

    #[test]
    fn rejects_ambiguous_or_invalid_thresholds() {
        let mut settings = Settings::default();
        settings.alert_critical_ratio = settings.alert_warning_ratio;
        assert_eq!(settings.validate(), Err("ALERT_THRESHOLDS_INVALID"));
        settings = Settings::default();
        settings.polling_hz = 60;
        assert_eq!(settings.validate(), Err("POLLING_HZ_INVALID"));
    }

    #[test]
    fn rejects_conflicting_startup_modes() {
        let settings = Settings {
            start_minimized: true,
            start_fullscreen: true,
            ..Settings::default()
        };
        assert_eq!(settings.validate(), Err("STARTUP_MODE_INVALID"));
    }

    #[test]
    fn preference_save_preserves_newer_placement() {
        let path = temporary_path();
        let store = SettingsStore::load(path.clone()).expect("load defaults");
        let mut stale_form = store.get();
        store.remember_placement(Some("DISPLAY5".to_string()), 2560, 899, 1024, 560);
        stale_form.polling_hz = 10;
        let saved = store
            .update_preferences(stale_form)
            .expect("save preferences");
        assert_eq!(saved.selected_monitor.as_deref(), Some("DISPLAY5"));
        assert_eq!(saved.window_x, Some(2560));
        assert_eq!(saved.window_y, Some(899));
        assert_eq!(saved.window_width, 1024);
        assert_eq!(saved.window_height, 560);
        fs::remove_dir_all(path.parent().expect("temporary parent")).expect("cleanup");
    }

    #[test]
    fn legacy_settings_default_fullscreen_to_false() {
        let path = temporary_path();
        fs::create_dir_all(path.parent().expect("temporary parent")).expect("temporary directory");
        let mut value = serde_json::to_value(Settings::default()).expect("settings JSON value");
        value
            .as_object_mut()
            .expect("settings object")
            .remove("start_fullscreen");
        fs::write(
            &path,
            serde_json::to_vec_pretty(&value).expect("legacy JSON"),
        )
        .expect("write legacy settings");
        let loaded = SettingsStore::load(path.clone()).expect("load legacy settings");
        assert!(!loaded.get().start_fullscreen);
        fs::remove_dir_all(path.parent().expect("temporary parent")).expect("cleanup");
    }

    #[test]
    fn placement_preserves_the_last_valid_size() {
        let store = SettingsStore::load(temporary_path()).expect("load defaults");
        store.remember_placement(None, 0, 0, 640, 480);
        assert_eq!(store.get().window_width, 1280);
        assert_eq!(store.get().window_height, 760);
        store.remember_placement(None, 0, 0, MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT);
        assert_eq!(store.get().window_width, MIN_WINDOW_WIDTH);
        assert_eq!(store.get().window_height, MIN_WINDOW_HEIGHT);
        store.remember_placement(Some("DISPLAY2".to_string()), 10, 20, 1920, 1080);
        assert_eq!(store.get().window_width, 1920);
        assert_eq!(store.get().window_height, 1080);
    }

    #[test]
    fn missing_monitor_read_does_not_clear_selection() {
        let store = SettingsStore::load(temporary_path()).expect("load defaults");
        store.remember_placement(Some("DISPLAY2".to_string()), 10, 20, 1280, 760);
        store.remember_placement(None, 30, 40, 1280, 760);
        assert_eq!(store.get().selected_monitor.as_deref(), Some("DISPLAY2"));
        assert_eq!(store.get().window_x, Some(30));
        assert_eq!(store.get().window_y, Some(40));
    }

    #[test]
    fn settings_roundtrip_contains_no_telemetry() {
        let path = temporary_path();
        let store = SettingsStore::load(path.clone()).expect("load defaults");
        let mut next = store.get();
        next.polling_hz = 10;
        next.selected_monitor = Some("DISPLAY2".to_string());
        store.update(next).expect("save");
        let loaded = SettingsStore::load(path.clone()).expect("reload");
        assert_eq!(loaded.get().polling_hz, 10);
        let mut replacement = loaded.get();
        replacement.polling_hz = 2;
        loaded
            .update(replacement)
            .expect("replace existing settings");
        let reloaded = SettingsStore::load(path.clone()).expect("reload replacement");
        assert_eq!(reloaded.get().polling_hz, 2);
        let serialized = fs::read_to_string(&path).expect("settings JSON");
        assert!(!serialized.contains("frame"));
        assert!(!serialized.contains("passphrase"));
        fs::remove_dir_all(path.parent().expect("temporary parent")).expect("cleanup");
    }
}

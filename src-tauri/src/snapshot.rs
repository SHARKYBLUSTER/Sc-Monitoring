// Catalog reading logic adapted from the official CIG telemetry-viewer.
// Changes: MVP allowlist, labels/kind/ratio in the DTO, weapons/contract mapping and alerts.
// See LICENSE-SDK.txt and NOTICE-SDK.txt at the project root.

use std::collections::HashMap;

use sc_field_catalog::{FieldDef, Kind, Limits, Surface, Value, FIELDS};
use sc_telemetry_client::TrackedContract;
use sc_telemetry_proto::v1::{
    ActorCrewRole, ActorLocomotionState, ActorOperatorMode, TelemetryStreamResponse, VehicleType,
};
use serde::{Deserialize, Serialize};

use crate::context::Context;

pub const SDK_SCHEMA: &str = "sc.game.telemetry.v1";
pub const SDK_TAG: &str = "sc-5.0.4";
pub const SNAPSHOT_VERSION: u32 = 2;

const ALLOWED_FIELDS: &[&str] = &[
    "alt",
    "radar_alt",
    "vsi",
    "speed",
    "atmo_density",
    "heading",
    "h2_fuel",
    "qt_fuel",
    "boost_reserves",
    "boost_output",
    "boost_engaged",
    "boost_critical",
    "g_current",
    "g_max",
    "is_landed",
    "gear",
    "vtol",
    "transformation",
    "ifcs_coupled",
    "ifcs_esp",
    "ifcs_gravity_comp",
    "ifcs_g_safe",
    "ifcs_cruise",
    "ifcs_speed_limiter",
    "ifcs_prox_assist",
    "ifcs_prox_assist_landing",
    "ifcs_stability",
    "ifcs_core",
    "ifcs_wind_comp",
    "ifcs_command_behaviour",
    "ifcs_spacebrake_boost",
    "hud_adv_scm",
    "hud_adv_nav",
    "hud_labels",
    "course_prediction",
    "ifcs_g_safe_boost_off",
    "flight_light_amp",
    "hull",
    "shields",
    "shield_front",
    "shield_back",
    "shield_left",
    "shield_right",
    "master_mode",
    "master_spooled",
    "qt_state",
    "qt_spool",
    "qt_calib",
    "qt_dest",
    "qt_eta",
    "qt_dist",
    "pwr_plants",
    "pwr_engines",
    "pwr_weapons",
    "pwr_coolers",
    "pwr_life_support",
    "pwr_gravity_gen",
    "pwr_sensors",
    "pwr_shields",
    "pwr_shield_emitters",
    "veh_name",
    "veh_class",
    "veh_manufacturer",
    "veh_type",
    "lights",
    "doors_open",
    "doors_lock",
    "ann_pwr",
    "ann_wpn",
    "ann_thr",
    "ann_shld",
    "ann_cool",
    "ann_qdrv",
    "ann_radr",
    "ann_prox",
    "ann_hit",
    "ann_misl",
    "health",
    "oxygen",
    "hunger",
    "thirst",
    "body_temp",
    "heart_rate",
    "gravity",
    "pressure",
    "intoxication",
    "locomotion",
    "crew_role",
    "seat_name",
    "operator_mode",
    "location",
    "location_system",
    "jurisdiction",
    "armistice_zone",
    "crime_stat",
    "uec",
    "ext_temp",
    "ambient_radiation",
    "breathable",
    "wpn_gimbal",
    "wpn_stagger",
    "wpn_prec_lines",
    "wpn_single_pip",
    "wpn_lag_pip",
    "wpn_pip_fade",
    "wpn_magnified",
    "wpn_decoys",
    "wpn_noise",
    "wpn_ready_count",
    "wpn_total_count",
    "wpn_preset_name",
    "pwr_all",
    "light_amp",
    "turret_light_amp",
];

const ALERT_FIELDS: &[&str] = &[
    "health",
    "oxygen",
    "hunger",
    "thirst",
    "body_temp",
    "h2_fuel",
    "qt_fuel",
    "boost_reserves",
    "hull",
    "shields",
    "shield_front",
    "shield_back",
    "shield_left",
    "shield_right",
    "ann_pwr",
    "ann_wpn",
    "ann_thr",
    "ann_shld",
    "ann_cool",
    "ann_qdrv",
    "ann_radr",
    "ann_prox",
    "ann_hit",
    "ann_misl",
];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ConnectionStatus {
    #[default]
    Offline,
    Connecting,
    Connected,
    AuthRequired,
    Error,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Freshness {
    Fresh,
    Stale,
    #[default]
    Unknown,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum AlertLevel {
    #[default]
    Nominal,
    Warning,
    Critical,
}

impl AlertLevel {
    pub fn rank(self) -> u8 {
        match self {
            Self::Nominal => 0,
            Self::Warning => 1,
            Self::Critical => 2,
        }
    }
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct ContextSnapshot {
    pub kind: Context,
    pub raw_kind: Context,
    pub locomotion: Option<String>,
    pub crew_role: Option<String>,
    pub operator_mode: Option<String>,
    pub seat_name: Option<String>,
    pub player_name: String,
    pub vehicle_name: Option<String>,
    pub vehicle_type: Option<String>,
    pub menu_open: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct FieldReading {
    pub label: &'static str,
    pub long_label: Option<&'static str>,
    pub kind: &'static str,
    pub text: String,
    pub bare: String,
    pub unit: Option<String>,
    pub value: Option<f64>,
    pub max: Option<f64>,
    pub ratio: Option<f64>,
    pub on: Option<bool>,
    pub level: Option<&'static str>,
}

#[derive(Clone, Debug, Serialize)]
pub struct WeaponSnapshot {
    pub name: String,
    pub powered: bool,
    pub ready_to_fire: bool,
    pub in_preset: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct CountermeasureSnapshot {
    pub kind: String,
    pub amount: u32,
}

#[derive(Clone, Debug, Serialize)]
pub struct WeaponsSnapshot {
    pub preset_index: u32,
    pub preset_name: String,
    pub weapons: Vec<WeaponSnapshot>,
    pub countermeasures: Vec<CountermeasureSnapshot>,
}

#[derive(Clone, Debug, Serialize)]
pub struct ContractSnapshot {
    pub revision: u32,
    pub title: Option<String>,
    pub objective: Option<String>,
    pub objectives_completed: Option<u32>,
    pub objectives_total: Option<u32>,
    pub pending: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct AlertSnapshot {
    pub field_id: String,
    pub level: AlertLevel,
    pub ratio: Option<f64>,
}

#[derive(Clone, Debug, Serialize)]
pub struct MonitoringSnapshot {
    pub snapshot_version: u32,
    pub sdk_schema: &'static str,
    pub sdk_tag: &'static str,
    pub snapshot_created_unix_ms: u64,
    pub connection: ConnectionStatus,
    pub connection_detail: Option<&'static str>,
    pub freshness: Freshness,
    pub frame_sequence: Option<u64>,
    pub frame_age_ms: Option<u64>,
    pub last_progress_unix_ms: Option<u64>,
    pub context: ContextSnapshot,
    pub fields: HashMap<&'static str, FieldReading>,
    pub weapons: Option<WeaponsSnapshot>,
    pub tracked_contract: Option<ContractSnapshot>,
    pub alerts: Vec<AlertSnapshot>,
}

fn kind_name(kind: Kind) -> &'static str {
    match kind {
        Kind::Scalar => "scalar",
        Kind::Ratio01 => "ratio01",
        Kind::Gauge => "gauge",
        Kind::Enum => "enum",
        Kind::Bool => "bool",
        Kind::Count => "count",
    }
}

pub fn readings(frame: &TelemetryStreamResponse) -> HashMap<&'static str, FieldReading> {
    FIELDS
        .iter()
        .filter(|definition| ALLOWED_FIELDS.contains(&definition.id))
        .filter_map(|definition| {
            Some((definition.id, reading(definition, definition.read(frame)?)))
        })
        .collect()
}

fn reading(definition: &FieldDef, value: Value<'_>) -> FieldReading {
    let text = sc_field_catalog::format(definition, value, Surface::Title);
    let numeric = matches!(
        value,
        Value::F32(_) | Value::I32(_) | Value::U32(_) | Value::I64(_) | Value::Gauge { .. }
    );
    let (bare, unit) = if numeric {
        split_unit(definition, &text)
    } else {
        (text.as_str(), None)
    };
    let (bare, unit) = (bare.to_string(), unit.map(str::to_string));
    let (number, max_value, on) = match value {
        Value::F32(v) => (display_number(definition, f64::from(v)), None, None),
        Value::I32(v) => (display_number(definition, f64::from(v)), None, None),
        Value::U32(v) => (display_number(definition, f64::from(v)), None, None),
        Value::I64(v) => (display_number(definition, v as f64), None, None),
        Value::Gauge { current, max } => (
            display_number(definition, f64::from(current)),
            display_number(definition, f64::from(max)),
            None,
        ),
        Value::Bool(v) => (None, None, Some(v)),
        Value::Availability { enabled, active } => (None, None, Some(enabled && active)),
        Value::Str(_) | Value::Enum { .. } => (None, None, None),
    };
    let ratio = match value {
        Value::Gauge { current, max } if max > 0.0 && max_value.is_some() => {
            valid_ratio(f64::from(current / max), number)
        }
        Value::F32(v) if definition.kind == Kind::Ratio01 => valid_ratio(f64::from(v), number),
        _ => None,
    };

    FieldReading {
        label: definition.label,
        long_label: definition.long_label,
        kind: kind_name(definition.kind),
        level: number.and_then(|number| level(definition, number)),
        text,
        bare,
        unit,
        value: number,
        max: max_value,
        ratio,
        on,
    }
}

fn valid_ratio(raw: f64, display: Option<f64>) -> Option<f64> {
    (raw.is_finite() && display.is_some()).then_some(raw)
}

fn display_number(definition: &FieldDef, raw: f64) -> Option<f64> {
    if !raw.is_finite() || (raw == 0.0 && definition.zero_sentinel.is_some()) {
        return None;
    }
    if definition
        .sentinel
        .is_some_and(|sentinel| sentinel.abs_ge.is_some_and(|limit| raw.abs() >= limit))
    {
        return None;
    }
    Some(
        definition
            .transform
            .map_or(raw, |transform| raw * transform.multiply),
    )
}

fn split_unit<'a>(definition: &FieldDef, text: &'a str) -> (&'a str, Option<&'a str>) {
    if let Some(unit) = definition.unit.filter(|unit| unit.starts_with(['°', '%'])) {
        if let Some(bare) = text.strip_suffix(unit) {
            return (bare, Some(&text[bare.len()..]));
        }
    }
    match text.rsplit_once(' ') {
        Some((bare, unit)) if !unit.is_empty() && !unit.contains(|c: char| c.is_ascii_digit()) => {
            (bare, Some(unit))
        }
        _ => (text, None),
    }
}

fn level(definition: &FieldDef, value: f64) -> Option<&'static str> {
    let at = |pick: fn(&Limits) -> Option<f64>| {
        pick(&definition.low).is_some_and(|limit| value <= limit)
            || pick(&definition.high).is_some_and(|limit| value >= limit)
    };
    if at(|limits| limits.critical) {
        Some("critical")
    } else if at(|limits| limits.danger) {
        Some("danger")
    } else if at(|limits| limits.warning) {
        Some("warning")
    } else {
        None
    }
}

fn non_empty(value: String) -> Option<String> {
    (!value.is_empty()).then_some(value)
}

fn locomotion_name(value: i32) -> &'static str {
    match ActorLocomotionState::try_from(value).unwrap_or(ActorLocomotionState::Unspecified) {
        ActorLocomotionState::Unspecified => "unspecified",
        ActorLocomotionState::OnFoot => "on_foot",
        ActorLocomotionState::Eva => "eva",
        ActorLocomotionState::Seated => "seated",
    }
}

fn crew_role_name(value: i32) -> &'static str {
    match ActorCrewRole::try_from(value).unwrap_or(ActorCrewRole::Unspecified) {
        ActorCrewRole::Unspecified => "unspecified",
        ActorCrewRole::Pilot => "pilot",
        ActorCrewRole::Gunner => "gunner",
        ActorCrewRole::Crew => "crew",
    }
}

fn operator_mode_name(value: i32) -> &'static str {
    match ActorOperatorMode::try_from(value).unwrap_or(ActorOperatorMode::Unspecified) {
        ActorOperatorMode::Unspecified => "unspecified",
        ActorOperatorMode::Inactive => "inactive",
        ActorOperatorMode::Flight => "flight",
        ActorOperatorMode::Combat => "combat",
        ActorOperatorMode::Turret => "turret",
        ActorOperatorMode::Missile => "missile",
        ActorOperatorMode::Scanning => "scanning",
        ActorOperatorMode::Mining => "mining",
        ActorOperatorMode::QuantumNavigation => "quantum_navigation",
        ActorOperatorMode::Refuel => "refuel",
        ActorOperatorMode::Salvage => "salvage",
    }
}

fn vehicle_type_name(value: i32) -> &'static str {
    match VehicleType::try_from(value).unwrap_or(VehicleType::Unspecified) {
        VehicleType::Unspecified => "unspecified",
        VehicleType::Spaceship => "spaceship",
        VehicleType::Ground => "ground",
        VehicleType::Gravlev => "gravlev",
        VehicleType::Boat => "boat",
    }
}

pub fn context_snapshot(frame: &TelemetryStreamResponse, stable: Context) -> ContextSnapshot {
    let actor = frame.actor.as_ref().and_then(|actor| actor.state.as_ref());
    let vehicle = frame
        .vehicle
        .as_ref()
        .and_then(|vehicle| vehicle.state.as_ref());
    ContextSnapshot {
        kind: stable,
        raw_kind: crate::context::detect_context(frame),
        locomotion: actor.map(|state| locomotion_name(state.locomotion).to_string()),
        crew_role: actor.map(|state| crew_role_name(state.crew_role).to_string()),
        operator_mode: actor.and_then(|state| {
            state
                .operator_mode
                .map(|mode| operator_mode_name(mode).to_string())
        }),
        seat_name: actor.and_then(|state| non_empty(state.seat_name.clone())),
        player_name: actor
            .map(|state| state.player_name.clone())
            .unwrap_or_default(),
        vehicle_name: vehicle.and_then(|state| non_empty(state.name.clone())),
        vehicle_type: vehicle.map(|state| vehicle_type_name(state.r#type).to_string()),
        menu_open: frame.game.as_ref().is_some_and(|game| game.menu_open),
    }
}

pub fn weapons_snapshot(frame: &TelemetryStreamResponse) -> Option<WeaponsSnapshot> {
    let weapons = frame.weapons.as_ref()?;
    Some(WeaponsSnapshot {
        preset_index: weapons.preset_index,
        preset_name: weapons.preset_name.clone(),
        weapons: weapons
            .weapons
            .iter()
            .map(|weapon| WeaponSnapshot {
                name: weapon.name.clone(),
                powered: weapon.is_powered,
                ready_to_fire: weapon.ready_to_fire,
                in_preset: weapon.contained_in_preset,
            })
            .collect(),
        countermeasures: weapons
            .countermeasures
            .iter()
            .map(|countermeasure| CountermeasureSnapshot {
                kind: match sc_telemetry_proto::v1::countermeasures::CountermeasureType::try_from(
                    countermeasure.r#type,
                ) {
                    Ok(sc_telemetry_proto::v1::countermeasures::CountermeasureType::Decoy) => {
                        "decoy"
                    }
                    Ok(sc_telemetry_proto::v1::countermeasures::CountermeasureType::Noise) => {
                        "noise"
                    }
                    _ => "unknown",
                }
                .to_string(),
                amount: countermeasure.amount,
            })
            .collect(),
    })
}

pub fn contract_snapshot(tracked: Option<&TrackedContract>) -> Option<ContractSnapshot> {
    let tracked = tracked?;
    let details = tracked.details.as_deref();
    Some(ContractSnapshot {
        revision: tracked.revision,
        title: details.and_then(|details| non_empty(details.title.clone())),
        objective: details.and_then(|details| {
            details
                .current_objective
                .as_ref()
                .and_then(|objective| non_empty(objective.text.clone()))
        }),
        objectives_completed: details.map(|details| details.objectives_completed),
        objectives_total: details.map(|details| details.objectives_total),
        pending: tracked.pending(),
    })
}

fn ratio_level(ratio: f64, warning: f64, critical: f64) -> AlertLevel {
    if ratio <= critical {
        AlertLevel::Critical
    } else if ratio <= warning {
        AlertLevel::Warning
    } else {
        AlertLevel::Nominal
    }
}

fn catalog_level(level: Option<&'static str>) -> AlertLevel {
    match level {
        Some("critical") => AlertLevel::Critical,
        Some("danger" | "warning") => AlertLevel::Warning,
        _ => AlertLevel::Nominal,
    }
}

pub fn evaluate_alerts(
    fields: &HashMap<&'static str, FieldReading>,
    warning_ratio: f64,
    critical_ratio: f64,
) -> Vec<AlertSnapshot> {
    ALERT_FIELDS
        .iter()
        .filter_map(|field_id| {
            let reading = fields.get(field_id)?;
            let mut level = match reading.ratio {
                Some(ratio) => ratio_level(ratio, warning_ratio, critical_ratio),
                None => catalog_level(reading.level),
            };
            if reading.text.to_ascii_uppercase().contains("MAJOR") {
                level = AlertLevel::Critical;
            }
            Some(AlertSnapshot {
                field_id: (*field_id).to_string(),
                level,
                ratio: reading.ratio,
            })
        })
        .collect()
}

pub fn empty_snapshot(
    connection: ConnectionStatus,
    connection_detail: Option<&'static str>,
    created_unix_ms: u64,
) -> MonitoringSnapshot {
    MonitoringSnapshot {
        snapshot_version: SNAPSHOT_VERSION,
        sdk_schema: SDK_SCHEMA,
        sdk_tag: SDK_TAG,
        snapshot_created_unix_ms: created_unix_ms,
        connection,
        connection_detail,
        freshness: Freshness::Unknown,
        frame_sequence: None,
        frame_age_ms: None,
        last_progress_unix_ms: None,
        context: ContextSnapshot::default(),
        fields: HashMap::new(),
        weapons: None,
        tracked_contract: None,
        alerts: Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sc_telemetry_proto::v1::{
        ActorFrame, ActorState, ActorVitals, ContractDetails, ContractObjective, GameFrame,
        GameState, Gauge, VehicleDoorState, VehicleFlight, VehicleFlightInstruments,
        VehicleFlightState, VehicleFrame, VehiclePowerState, VehicleState, VehicleThrusterBoost,
        WeaponState, WeaponsFrame,
    };
    use std::sync::Arc;

    #[test]
    fn readings_exclude_identity_and_debug_fields_but_include_requested_uec() {
        let frame = TelemetryStreamResponse {
            actor: Some(ActorFrame {
                state: Some(ActorState {
                    player_name: "private-player".to_string(),
                    uec_balance: 42,
                    ..ActorState::default()
                }),
                ..ActorFrame::default()
            }),
            game: Some(GameFrame {
                debug: Some(sc_telemetry_proto::v1::GameDebugInfo {
                    fps: 144.0,
                    ..Default::default()
                }),
                ..GameFrame::default()
            }),
            ..TelemetryStreamResponse::default()
        };
        let fields = readings(&frame);
        assert!(!fields.contains_key("player_name"));
        assert!(!fields.contains_key("fps"));
        let uec = fields.get("uec").expect("uec reading");
        assert_eq!(uec.value, Some(42.0));
        assert_eq!(uec.text, "42 aUEC");
        assert_eq!(uec.long_label, Some("UEC Balance"));
    }

    #[test]
    fn gauge_ratio_uses_raw_current_and_max() {
        let frame = TelemetryStreamResponse {
            actor: Some(ActorFrame {
                vitals: Some(ActorVitals {
                    health: Some(Gauge {
                        current: 25.0,
                        max: 100.0,
                    }),
                    ..ActorVitals::default()
                }),
                ..ActorFrame::default()
            }),
            ..TelemetryStreamResponse::default()
        };
        let fields = readings(&frame);
        let health = fields.get("health").expect("health reading");
        assert_eq!(health.ratio, Some(0.25));
        assert_eq!(
            evaluate_alerts(&fields, 0.25, 0.10)[0].level,
            AlertLevel::Warning
        );
    }

    #[test]
    fn intoxication_preserves_numeric_level_and_catalog_text() {
        for (level, expected) in [
            (0, "SOBER"),
            (1, "MILD"),
            (2, "INTOXICATED"),
            (3, "OVERDOSED"),
        ] {
            let frame = TelemetryStreamResponse {
                actor: Some(ActorFrame {
                    vitals: Some(ActorVitals {
                        intoxication_level: level,
                        ..ActorVitals::default()
                    }),
                    ..ActorFrame::default()
                }),
                ..TelemetryStreamResponse::default()
            };
            let fields = readings(&frame);
            let reading = fields.get("intoxication").expect("intoxication reading");
            assert_eq!(reading.kind, "count");
            assert_eq!(reading.value, Some(f64::from(level)));
            assert_eq!(reading.text, expected);
            assert_eq!(reading.bare, expected);
        }
    }

    #[test]
    fn sentinel_or_non_finite_display_suppresses_ratio() {
        assert_eq!(valid_ratio(0.0, None), None);
        assert_eq!(valid_ratio(f64::INFINITY, Some(1.0)), None);
        assert_eq!(valid_ratio(0.25, Some(25.0)), Some(0.25));
    }

    #[test]
    fn weapons_keep_individual_states() {
        let frame = TelemetryStreamResponse {
            weapons: Some(WeaponsFrame {
                preset_name: "Laser".to_string(),
                weapons: vec![WeaponState {
                    name: "Repeater".to_string(),
                    is_powered: true,
                    ready_to_fire: false,
                    contained_in_preset: true,
                }],
                ..WeaponsFrame::default()
            }),
            ..TelemetryStreamResponse::default()
        };
        let weapons = weapons_snapshot(&frame).expect("weapons snapshot");
        assert_eq!(weapons.preset_name, "Laser");
        assert_eq!(weapons.weapons[0].name, "Repeater");
        assert!(weapons.weapons[0].powered);
        assert!(!weapons.weapons[0].ready_to_fire);
    }

    #[test]
    fn context_snapshot_keeps_player_handle_empty_until_sent() {
        let empty = context_snapshot(&TelemetryStreamResponse::default(), Context::Unknown);
        assert_eq!(empty.player_name, "");

        let frame = TelemetryStreamResponse {
            actor: Some(ActorFrame {
                state: Some(ActorState {
                    player_name: "Aurora MR".to_string(),
                    ..ActorState::default()
                }),
                ..ActorFrame::default()
            }),
            ..TelemetryStreamResponse::default()
        };
        let context = context_snapshot(&frame, Context::OnFoot);
        assert_eq!(context.player_name, "Aurora MR");
        assert!(!readings(&frame).contains_key("player_name"));
    }

    #[test]
    fn context_snapshot_preserves_vehicle_presence() {
        let frame = TelemetryStreamResponse {
            vehicle: Some(VehicleFrame {
                state: Some(VehicleState {
                    name: "Test Ship".to_string(),
                    ..VehicleState::default()
                }),
            }),
            ..TelemetryStreamResponse::default()
        };
        let context = context_snapshot(&frame, Context::Pilot);
        assert_eq!(context.vehicle_name.as_deref(), Some("Test Ship"));
        assert_eq!(context.kind, Context::Pilot);
    }

    #[test]
    fn vehicle_flight_state_maps_bool_and_optional_deployment_enums() {
        let frame = TelemetryStreamResponse {
            vehicle: Some(VehicleFrame {
                state: Some(VehicleState {
                    flight: Some(VehicleFlight {
                        state: Some(VehicleFlightState {
                            is_landed: true,
                            gear: Some(3),
                            vtol: Some(2),
                            transformation: Some(1),
                        }),
                        ..VehicleFlight::default()
                    }),
                    ..VehicleState::default()
                }),
            }),
            ..TelemetryStreamResponse::default()
        };
        let fields = readings(&frame);

        let landed = fields.get("is_landed").expect("landed reading");
        assert_eq!(landed.kind, "bool");
        assert_eq!(landed.on, Some(true));
        assert_eq!(landed.text, "LND");
        for (id, expected) in [
            ("gear", "DEPLOYED"),
            ("vtol", "DEPLOYING"),
            ("transformation", "RETRACTED"),
        ] {
            let reading = fields.get(id).expect("deployment reading");
            assert_eq!(reading.kind, "enum");
            assert_eq!(reading.on, None);
            assert_eq!(reading.text, expected);
        }

        let missing = readings(&TelemetryStreamResponse::default());
        for id in ["is_landed", "gear", "vtol", "transformation"] {
            assert!(!missing.contains_key(id));
        }
    }

    #[test]
    fn vehicle_power_maps_all_nine_bools_and_preserves_absence() {
        let expected = [
            ("pwr_plants", true),
            ("pwr_engines", false),
            ("pwr_weapons", true),
            ("pwr_coolers", false),
            ("pwr_life_support", true),
            ("pwr_gravity_gen", false),
            ("pwr_sensors", true),
            ("pwr_shields", false),
            ("pwr_shield_emitters", true),
        ];
        let frame = TelemetryStreamResponse {
            vehicle: Some(VehicleFrame {
                state: Some(VehicleState {
                    power: Some(VehiclePowerState {
                        powerplants: true,
                        engines: false,
                        weapons: true,
                        coolers: false,
                        life_support: true,
                        gravity_generators: false,
                        sensors: true,
                        shield_generators: false,
                        shield_emitters: true,
                    }),
                    ..VehicleState::default()
                }),
            }),
            ..TelemetryStreamResponse::default()
        };
        let fields = readings(&frame);
        for (id, expected_on) in expected {
            let reading = fields.get(id).expect("vehicle power reading");
            assert_eq!(reading.kind, "bool");
            assert_eq!(reading.on, Some(expected_on));
            assert_eq!(reading.ratio, None);
            assert_eq!(reading.text, if expected_on { "ON" } else { "OFF" });
        }

        let missing = readings(&TelemetryStreamResponse::default());
        for (id, _) in expected {
            assert!(!missing.contains_key(id));
        }
    }

    #[test]
    fn vehicle_doors_and_boost_preserve_enum_ratio_and_bool_states() {
        let frame = TelemetryStreamResponse {
            vehicle: Some(VehicleFrame {
                state: Some(VehicleState {
                    doors: Some(VehicleDoorState {
                        open_state: 2,
                        lock_state: 2,
                    }),
                    flight: Some(VehicleFlight {
                        instruments: Some(VehicleFlightInstruments {
                            boost: Some(VehicleThrusterBoost {
                                engaged: true,
                                output: 0.65,
                                reserves: 0.42,
                                critical: true,
                            }),
                            ..VehicleFlightInstruments::default()
                        }),
                        ..VehicleFlight::default()
                    }),
                    ..VehicleState::default()
                }),
            }),
            ..TelemetryStreamResponse::default()
        };
        let fields = readings(&frame);

        let doors = fields.get("doors_open").expect("door open reading");
        assert_eq!(doors.kind, "enum");
        assert_eq!(doors.text, "CLOSED");
        let locks = fields.get("doors_lock").expect("door lock reading");
        assert_eq!(locks.kind, "enum");
        assert_eq!(locks.text, "LOCKED");

        let reserves = fields
            .get("boost_reserves")
            .expect("boost reserves reading");
        assert_eq!(reserves.kind, "ratio01");
        assert!((reserves.ratio.expect("boost reserves ratio") - 0.42).abs() < 0.0001);
        let output = fields.get("boost_output").expect("boost output reading");
        assert_eq!(output.kind, "ratio01");
        assert!((output.ratio.expect("boost output ratio") - 0.65).abs() < 0.0001);
        let engaged = fields.get("boost_engaged").expect("boost engaged reading");
        assert_eq!(engaged.on, Some(true));
        assert_eq!(engaged.text, "ENGAGED");
        let critical = fields
            .get("boost_critical")
            .expect("boost critical reading");
        assert_eq!(critical.on, Some(true));
        assert_eq!(critical.text, "CRITICAL");

        let missing = readings(&TelemetryStreamResponse::default());
        for id in [
            "doors_open",
            "doors_lock",
            "boost_reserves",
            "boost_output",
            "boost_engaged",
            "boost_critical",
        ] {
            assert!(!missing.contains_key(id));
        }
    }

    #[test]
    fn contract_snapshot_maps_empty_title_and_objective_to_none() {
        let tracked = TrackedContract {
            revision: 3,
            details: Some(Arc::new(ContractDetails {
                title: String::new(),
                current_objective: Some(ContractObjective {
                    text: String::new(),
                }),
                ..ContractDetails::default()
            })),
            details_revision: 3,
        };
        let snapshot = contract_snapshot(Some(&tracked)).expect("contract snapshot");
        assert_eq!(snapshot.title, None);
        assert_eq!(snapshot.objective, None);
        assert!(!snapshot.pending);
    }

    #[test]
    fn allowed_fields_exist_in_the_sdk_catalog() {
        for id in ALLOWED_FIELDS {
            assert!(
                FIELDS.iter().any(|definition| definition.id == *id),
                "Champ allowlisté absent du catalogue SDK : {id}"
            );
        }
    }

    #[test]
    fn empty_snapshot_matches_the_shared_frontend_fixture() {
        let actual = serde_json::to_value(empty_snapshot(ConnectionStatus::Offline, None, 0))
            .expect("snapshot JSON");
        let expected: serde_json::Value = serde_json::from_str(include_str!(
            "../../tests/fixtures/monitoring-snapshot.json"
        ))
        .expect("fixture JSON");
        assert_eq!(actual, expected);
    }

    #[test]
    fn game_state_enum_is_linked_for_schema_contract() {
        assert_eq!(GameState::InGame as i32, 3);
    }
}

use std::{
    collections::{HashMap, HashSet},
    time::{Duration, Instant},
};

use sc_telemetry_client::ContractLatch;
use sc_telemetry_proto::v1::TelemetryStreamResponse;

use crate::{
    context::{detect_context, Context, Stabilizer},
    settings::Settings,
    snapshot::{
        context_snapshot, contract_snapshot, empty_snapshot, evaluate_alerts, readings,
        weapons_snapshot, AlertLevel, AlertSnapshot, ConnectionStatus, Freshness,
        MonitoringSnapshot,
    },
};

const STALE_AFTER: Duration = Duration::from_secs(5);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FrameAccept {
    Accepted,
    Repeated,
}

pub struct CurrentState {
    connection: ConnectionStatus,
    connection_detail: Option<&'static str>,
    frame: Option<TelemetryStreamResponse>,
    contracts: ContractLatch,
    stabilizer: Stabilizer,
    last_sequence: Option<u64>,
    last_received_at: Option<Instant>,
    last_progress_at: Option<Instant>,
    alert_states: HashMap<String, (AlertLevel, Instant)>,
}

impl Default for CurrentState {
    fn default() -> Self {
        let now = Instant::now();
        Self {
            connection: ConnectionStatus::Offline,
            connection_detail: None,
            frame: None,
            contracts: ContractLatch::default(),
            stabilizer: Stabilizer::new(Context::Unknown, now),
            last_sequence: None,
            last_received_at: None,
            last_progress_at: None,
            alert_states: HashMap::new(),
        }
    }
}

impl CurrentState {
    pub fn set_connection(
        &mut self,
        connection: ConnectionStatus,
        detail: Option<&'static str>,
        now: Instant,
    ) {
        if connection != ConnectionStatus::Connected
            || self.connection != ConnectionStatus::Connected
        {
            self.clear_session(now);
        }
        self.connection = connection;
        self.connection_detail = detail;
    }

    fn clear_session(&mut self, now: Instant) {
        self.frame = None;
        self.contracts.clear();
        self.stabilizer = Stabilizer::new(Context::Unknown, now);
        self.last_sequence = None;
        self.last_received_at = None;
        self.last_progress_at = None;
        self.alert_states.clear();
    }

    pub fn push_frame(&mut self, frame: TelemetryStreamResponse, now: Instant) -> FrameAccept {
        let sequence = frame.header.as_ref().map(|header| header.sequence);
        if matches!((self.last_sequence, sequence), (Some(previous), Some(next)) if previous == next)
        {
            self.last_received_at = Some(now);
            return FrameAccept::Repeated;
        }

        let regressed = matches!((self.last_sequence, sequence), (Some(previous), Some(next)) if next < previous);
        if regressed {
            self.clear_session(now);
        }

        self.last_sequence = sequence;
        self.last_received_at = Some(now);
        self.last_progress_at = sequence.map(|_| now);
        self.contracts.absorb(&frame);
        let raw = detect_context(&frame);
        self.stabilizer.push(raw, now);
        self.frame = Some(frame);
        FrameAccept::Accepted
    }

    fn freshness(&self, now: Instant) -> Freshness {
        if self.connection != ConnectionStatus::Connected
            || self.frame.is_none()
            || self.last_sequence.is_none()
        {
            return Freshness::Unknown;
        }
        match self.last_progress_at {
            Some(last) if now.saturating_duration_since(last) >= STALE_AFTER => Freshness::Stale,
            Some(_) => Freshness::Fresh,
            None => Freshness::Unknown,
        }
    }

    pub fn snapshot(
        &mut self,
        settings: &Settings,
        now: Instant,
        unix_ms: u64,
    ) -> MonitoringSnapshot {
        let freshness = self.freshness(now);
        let frame_age_ms = self
            .last_received_at
            .map(|last| now.saturating_duration_since(last).as_millis() as u64);
        let last_progress_unix_ms = self.last_progress_at.map(|last| {
            let age_ms = now.saturating_duration_since(last).as_millis() as u64;
            unix_ms.saturating_sub(age_ms)
        });
        let mut snapshot = empty_snapshot(self.connection, self.connection_detail, unix_ms);
        snapshot.freshness = freshness;
        snapshot.frame_sequence = self.last_sequence;
        snapshot.frame_age_ms = frame_age_ms;
        snapshot.last_progress_unix_ms = last_progress_unix_ms;

        if let Some(frame) = self.frame.as_ref() {
            snapshot.context = context_snapshot(frame, self.stabilizer.stable());
            snapshot.fields = readings(frame);
            snapshot.weapons = weapons_snapshot(frame);
            snapshot.tracked_contract = contract_snapshot(self.contracts.current());
        }

        let candidates = evaluate_alerts(
            &snapshot.fields,
            settings.alert_warning_ratio,
            settings.alert_critical_ratio,
        );
        snapshot.alerts = self.temporize_alerts(
            candidates,
            Duration::from_secs_f64(settings.alert_hold_seconds),
            now,
        );
        snapshot
    }

    fn temporize_alerts(
        &mut self,
        candidates: Vec<AlertSnapshot>,
        hold: Duration,
        now: Instant,
    ) -> Vec<AlertSnapshot> {
        let present: HashSet<&str> = candidates
            .iter()
            .map(|candidate| candidate.field_id.as_str())
            .collect();
        self.alert_states
            .retain(|field_id, _| present.contains(field_id.as_str()));

        let mut active = Vec::new();
        for candidate in candidates {
            let previous = self.alert_states.get(&candidate.field_id).copied();
            let next = match previous {
                None => candidate.level,
                Some((previous_level, _)) if previous_level == candidate.level => previous_level,
                Some((previous_level, _)) if candidate.level.rank() > previous_level.rank() => {
                    candidate.level
                }
                Some((_, since)) if now.saturating_duration_since(since) >= hold => candidate.level,
                Some((previous_level, _)) => previous_level,
            };

            if next == AlertLevel::Nominal {
                self.alert_states.remove(&candidate.field_id);
                continue;
            }
            if previous.map(|state| state.0) != Some(next) {
                self.alert_states
                    .insert(candidate.field_id.clone(), (next, now));
            }
            active.push(AlertSnapshot {
                level: next,
                ..candidate
            });
        }
        active
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sc_telemetry_proto::v1::{
        ActorContract, ActorCrewRole, ActorLocomotionState, ActorVitals, ContractDetails,
        FrameHeader, GameState, Gauge,
    };

    fn frame(sequence: u64) -> TelemetryStreamResponse {
        let mut frame = crate::context::frame(
            GameState::InGame,
            ActorLocomotionState::OnFoot,
            ActorCrewRole::Unspecified,
            None,
            false,
        );
        frame.header = Some(FrameHeader {
            sequence,
            ..FrameHeader::default()
        });
        frame
    }

    fn connected(now: Instant) -> CurrentState {
        let mut state = CurrentState::default();
        state.set_connection(ConnectionStatus::Connected, None, now);
        state
    }

    #[test]
    fn repeated_sequence_does_not_reset_freshness() {
        let now = Instant::now();
        let mut state = connected(now);
        state.push_frame(frame(10), now);
        let initial = state.snapshot(&Settings::default(), now, 10_000);
        assert_eq!(initial.freshness, Freshness::Fresh);
        assert_eq!(initial.last_progress_unix_ms, Some(10_000));

        let later = now + Duration::from_secs(6);
        assert_eq!(state.push_frame(frame(10), later), FrameAccept::Repeated);
        let snapshot = state.snapshot(&Settings::default(), later, 16_000);
        assert_eq!(snapshot.freshness, Freshness::Stale);
        assert_eq!(snapshot.frame_age_ms, Some(0));
        assert_eq!(snapshot.last_progress_unix_ms, Some(10_000));
    }

    #[test]
    fn regressing_sequence_starts_a_clean_session() {
        let now = Instant::now();
        let mut state = connected(now);
        state.push_frame(frame(10), now);
        state.push_frame(frame(11), now + Duration::from_millis(300));
        let restarted = now + Duration::from_secs(1);
        state.push_frame(frame(2), restarted);
        let snapshot = state.snapshot(&Settings::default(), restarted, 0);
        assert_eq!(snapshot.frame_sequence, Some(2));
        assert_eq!(snapshot.context.kind, Context::Unknown);
        assert_eq!(snapshot.context.raw_kind, Context::OnFoot);
        assert_eq!(snapshot.frame_age_ms, Some(0));
    }

    #[test]
    fn alert_recovery_is_held_but_escalation_is_immediate() {
        let now = Instant::now();
        let mut state = connected(now);
        let mut low = frame(1);
        low.actor.as_mut().expect("actor").vitals = Some(ActorVitals {
            health: Some(Gauge {
                current: 20.0,
                max: 100.0,
            }),
            ..ActorVitals::default()
        });
        state.push_frame(low, now);
        let settings = Settings::default();
        assert_eq!(
            state.snapshot(&settings, now, 0).alerts[0].level,
            AlertLevel::Warning
        );

        let mut recovered = frame(2);
        recovered.actor.as_mut().expect("actor").vitals = Some(ActorVitals {
            health: Some(Gauge {
                current: 90.0,
                max: 100.0,
            }),
            ..ActorVitals::default()
        });
        let during_hold = now + Duration::from_millis(500);
        state.push_frame(recovered.clone(), during_hold);
        assert_eq!(
            state.snapshot(&settings, during_hold, 0).alerts[0].level,
            AlertLevel::Warning
        );

        let after_hold = now + Duration::from_millis(1100);
        state.push_frame(recovered, after_hold);
        assert!(state.snapshot(&settings, after_hold, 0).alerts.is_empty());
    }

    #[test]
    fn missing_header_preserves_session_until_sequence_recovers() {
        fn with_contract(
            mut frame: TelemetryStreamResponse,
            with_details: bool,
        ) -> TelemetryStreamResponse {
            frame
                .actor
                .as_mut()
                .expect("actor")
                .state
                .as_mut()
                .expect("actor state")
                .tracked_contract = Some(ActorContract {
                revision: 7,
                details: with_details.then(|| ContractDetails {
                    title: "Cargo Haul".to_string(),
                    ..ContractDetails::default()
                }),
            });
            frame
        }

        let now = Instant::now();
        let mut state = connected(now);
        state.push_frame(with_contract(frame(10), true), now);
        let established_at = now + Duration::from_millis(300);
        state.push_frame(with_contract(frame(11), false), established_at);
        let established = state.snapshot(&Settings::default(), established_at, 10_300);
        assert_eq!(established.context.kind, Context::OnFoot);
        assert_eq!(
            established
                .tracked_contract
                .as_ref()
                .and_then(|contract| contract.title.as_deref()),
            Some("Cargo Haul")
        );

        let mut without_header = with_contract(frame(11), false);
        without_header.header = None;
        let missing_at = now + Duration::from_millis(400);
        assert_eq!(
            state.push_frame(without_header, missing_at),
            FrameAccept::Accepted
        );
        let missing = state.snapshot(&Settings::default(), missing_at, 10_400);
        assert_eq!(missing.freshness, Freshness::Unknown);
        assert_eq!(missing.frame_sequence, None);
        assert_eq!(missing.last_progress_unix_ms, None);
        assert_eq!(missing.frame_age_ms, Some(0));
        assert_eq!(missing.context.kind, Context::OnFoot);
        assert_eq!(missing.context.raw_kind, Context::OnFoot);
        assert_eq!(
            missing
                .tracked_contract
                .as_ref()
                .and_then(|contract| contract.title.as_deref()),
            Some("Cargo Haul")
        );

        let recovered_at = now + Duration::from_millis(500);
        state.push_frame(with_contract(frame(12), false), recovered_at);
        let recovered = state.snapshot(&Settings::default(), recovered_at, 10_500);
        assert_eq!(recovered.freshness, Freshness::Fresh);
        assert_eq!(recovered.frame_sequence, Some(12));
        assert_eq!(recovered.last_progress_unix_ms, Some(10_500));
        assert_eq!(recovered.context.kind, Context::OnFoot);
        assert_eq!(
            recovered
                .tracked_contract
                .as_ref()
                .and_then(|contract| contract.title.as_deref()),
            Some("Cargo Haul")
        );
    }

    #[test]
    fn missing_sequence_is_never_reported_fresh() {
        let now = Instant::now();
        let mut state = connected(now);
        let mut without_sequence = frame(1);
        without_sequence.header = None;
        state.push_frame(without_sequence, now);
        let snapshot = state.snapshot(&Settings::default(), now, 0);
        assert_eq!(snapshot.freshness, Freshness::Unknown);
        assert_eq!(snapshot.last_progress_unix_ms, None);
    }
}

use std::time::{Duration, Instant};

use sc_telemetry_proto::v1::{
    ActorCrewRole, ActorLocomotionState, ActorOperatorMode, ActorState, GameState,
    TelemetryStreamResponse,
};
use serde::{Deserialize, Serialize};

#[cfg(test)]
use sc_telemetry_proto::v1::{ActorFrame, GameFrame, TurretFrame};

const STABLE_DELAY: Duration = Duration::from_millis(250);

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Context {
    FrontEnd,
    Loading,
    OnFoot,
    Eva,
    Quantum,
    Pilot,
    Combat,
    Turret,
    Gunner,
    Crew,
    #[default]
    Unknown,
}

pub fn detect_context(frame: &TelemetryStreamResponse) -> Context {
    let Some(game) = frame.game.as_ref() else {
        return Context::Unknown;
    };

    match GameState::try_from(game.state) {
        Ok(GameState::FrontEnd) => return Context::FrontEnd,
        Ok(GameState::Loading) => return Context::Loading,
        Ok(GameState::InGame) => {}
        _ => return Context::Unknown,
    }

    let Some(actor) = frame.actor.as_ref().and_then(|frame| frame.state.as_ref()) else {
        return Context::Unknown;
    };

    match ActorLocomotionState::try_from(actor.locomotion) {
        Ok(ActorLocomotionState::OnFoot) => Context::OnFoot,
        Ok(ActorLocomotionState::Eva) => Context::Eva,
        Ok(ActorLocomotionState::Seated) => detect_seated(frame, actor),
        _ => Context::Unknown,
    }
}

fn detect_seated(frame: &TelemetryStreamResponse, actor: &ActorState) -> Context {
    let operator_mode = actor
        .operator_mode
        .and_then(|value| ActorOperatorMode::try_from(value).ok());

    if matches!(operator_mode, Some(ActorOperatorMode::QuantumNavigation)) {
        return Context::Quantum;
    }
    if matches!(operator_mode, Some(ActorOperatorMode::Turret)) {
        return Context::Turret;
    }
    if matches!(
        operator_mode,
        Some(ActorOperatorMode::Combat | ActorOperatorMode::Missile)
    ) {
        return Context::Combat;
    }

    match ActorCrewRole::try_from(actor.crew_role) {
        Ok(ActorCrewRole::Gunner) if frame.turret.is_some() => Context::Turret,
        Ok(ActorCrewRole::Gunner) => Context::Gunner,
        Ok(ActorCrewRole::Pilot) => Context::Pilot,
        Ok(ActorCrewRole::Crew) => Context::Crew,
        _ => Context::Unknown,
    }
}

pub struct Stabilizer {
    stable: Context,
    candidate: Context,
    since: Instant,
}

impl Stabilizer {
    pub fn new(initial: Context, now: Instant) -> Self {
        Self {
            stable: initial,
            candidate: initial,
            since: now,
        }
    }

    pub fn push(&mut self, next: Context, now: Instant) -> Context {
        if next != self.candidate {
            self.candidate = next;
            self.since = now;
        }
        if self.candidate != self.stable && now.duration_since(self.since) >= STABLE_DELAY {
            self.stable = self.candidate;
        }
        self.stable
    }

    pub fn stable(&self) -> Context {
        self.stable
    }
}

#[cfg(test)]
pub(crate) fn frame(
    game_state: GameState,
    locomotion: ActorLocomotionState,
    crew_role: ActorCrewRole,
    operator_mode: Option<ActorOperatorMode>,
    with_turret: bool,
) -> TelemetryStreamResponse {
    TelemetryStreamResponse {
        game: Some(GameFrame {
            state: game_state as i32,
            ..GameFrame::default()
        }),
        actor: Some(ActorFrame {
            state: Some(ActorState {
                locomotion: locomotion as i32,
                crew_role: crew_role as i32,
                operator_mode: operator_mode.map(|mode| mode as i32),
                ..ActorState::default()
            }),
            ..ActorFrame::default()
        }),
        turret: with_turret.then_some(TurretFrame {
            light_amplification: false,
        }),
        ..TelemetryStreamResponse::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    use ActorCrewRole::{Crew, Gunner, Pilot, Unspecified as NoRole};
    use ActorLocomotionState::{Eva, OnFoot, Seated, Unspecified as NoLocomotion};
    use ActorOperatorMode::{Combat, Flight, QuantumNavigation};

    #[test]
    fn context_priority_matches_the_frozen_mvp_rules() {
        assert_eq!(
            detect_context(&frame(GameState::FrontEnd, OnFoot, NoRole, None, false)),
            Context::FrontEnd
        );
        assert_eq!(
            detect_context(&frame(GameState::Loading, OnFoot, NoRole, None, false)),
            Context::Loading
        );
        assert_eq!(
            detect_context(&frame(GameState::InGame, OnFoot, NoRole, None, false)),
            Context::OnFoot
        );
        assert_eq!(
            detect_context(&frame(GameState::InGame, Eva, NoRole, None, false)),
            Context::Eva
        );
        assert_eq!(
            detect_context(&frame(
                GameState::InGame,
                Seated,
                Pilot,
                Some(Flight),
                false,
            )),
            Context::Pilot
        );
        assert_eq!(
            detect_context(&frame(
                GameState::InGame,
                Seated,
                Pilot,
                Some(Combat),
                false,
            )),
            Context::Combat
        );
        assert_eq!(
            detect_context(&frame(
                GameState::InGame,
                Seated,
                Gunner,
                Some(Combat),
                false,
            )),
            Context::Combat
        );
        assert_eq!(
            detect_context(&frame(GameState::InGame, Seated, Gunner, None, true)),
            Context::Turret
        );
        assert_eq!(
            detect_context(&frame(GameState::InGame, Seated, Gunner, None, false)),
            Context::Gunner
        );
        assert_eq!(
            detect_context(&frame(GameState::InGame, Seated, Crew, None, false)),
            Context::Crew
        );
        assert_eq!(
            detect_context(&frame(GameState::InGame, Seated, NoRole, None, false)),
            Context::Unknown
        );
        assert_eq!(
            detect_context(&frame(GameState::InGame, NoLocomotion, NoRole, None, false)),
            Context::Unknown
        );
    }

    #[test]
    fn combat_context_requires_seated_locomotion() {
        assert_eq!(
            detect_context(&frame(
                GameState::InGame,
                OnFoot,
                Pilot,
                Some(Combat),
                false,
            )),
            Context::OnFoot
        );
        assert_eq!(
            detect_context(&frame(
                GameState::InGame,
                Seated,
                NoRole,
                Some(Combat),
                false,
            )),
            Context::Combat
        );
    }

    #[test]
    fn quantum_context_requires_seated_locomotion_and_takes_priority() {
        assert_eq!(
            detect_context(&frame(
                GameState::InGame,
                OnFoot,
                Pilot,
                Some(QuantumNavigation),
                false,
            )),
            Context::OnFoot
        );
        assert_eq!(
            detect_context(&frame(
                GameState::InGame,
                Seated,
                Pilot,
                Some(QuantumNavigation),
                false,
            )),
            Context::Quantum
        );
        assert_eq!(
            detect_context(&frame(
                GameState::InGame,
                Seated,
                Gunner,
                Some(QuantumNavigation),
                true,
            )),
            Context::Quantum
        );
    }

    #[test]
    fn stabilizer_waits_250_ms_and_restarts_on_a_new_candidate() {
        let now = Instant::now();
        let mut stabilizer = Stabilizer::new(Context::OnFoot, now);
        assert_eq!(stabilizer.push(Context::Pilot, now), Context::OnFoot);
        assert_eq!(
            stabilizer.push(Context::Pilot, now + Duration::from_millis(249)),
            Context::OnFoot
        );
        assert_eq!(
            stabilizer.push(Context::Combat, now + Duration::from_millis(249)),
            Context::OnFoot
        );
        assert_eq!(
            stabilizer.push(Context::Combat, now + Duration::from_millis(250)),
            Context::OnFoot
        );
        assert_eq!(
            stabilizer.push(Context::Combat, now + Duration::from_millis(499)),
            Context::Combat
        );
        assert_eq!(stabilizer.stable(), Context::Combat);
    }

    #[test]
    fn context_serde_uses_specification_names() {
        assert_eq!(
            serde_json::to_string(&Context::OnFoot).expect("serialize context"),
            "\"ON_FOOT\""
        );
        assert_eq!(
            serde_json::from_str::<Context>("\"PILOT\"").expect("deserialize context"),
            Context::Pilot
        );
        assert_eq!(
            serde_json::to_string(&Context::Quantum).expect("serialize quantum context"),
            "\"QUANTUM\""
        );
    }
}

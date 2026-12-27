use std::time::{Duration, Instant};

use sc_telemetry_proto::v1::{
    ActorCrewRole, ActorFrame, ActorLocomotionState, ActorOperatorMode, ActorState, GameFrame,
    GameState, TelemetryStreamResponse, TurretFrame,
};

const STABLE_DELAY: Duration = Duration::from_millis(250);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Context {
    FrontEnd,
    Loading,
    OnFoot,
    Eva,
    Pilot,
    Combat,
    Turret,
    Gunner,
    Crew,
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
}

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
        turret: with_turret.then(|| TurretFrame {
            light_amplification: false,
        }),
        ..TelemetryStreamResponse::default()
    }
}

pub fn run_checks() {
    use ActorCrewRole::{Crew, Gunner, Pilot, Unspecified as NoRole};
    use ActorLocomotionState::{Eva, OnFoot, Seated, Unspecified as NoLocomotion};
    use ActorOperatorMode::{Combat, Flight};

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

    let now = Instant::now();
    let mut stabilizer = Stabilizer::new(Context::OnFoot, now);
    assert_eq!(stabilizer.push(Context::Pilot, now), Context::OnFoot);
    assert_eq!(
        stabilizer.push(Context::Pilot, now + Duration::from_millis(249)),
        Context::OnFoot
    );
    assert_eq!(
        stabilizer.push(Context::Pilot, now + Duration::from_millis(250)),
        Context::Pilot
    );

    println!("CONTEXTS OK: transitions ordonnées et anti-rebond de 250 ms");
}

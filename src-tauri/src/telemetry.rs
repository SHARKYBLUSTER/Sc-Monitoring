use std::{
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use sc_telemetry_client::{
    backoff_delay, connect, service_client, trigger_game_action, ClientError, Passphrase,
};
use sc_telemetry_proto::v1::{TelemetryStreamRequest, TriggerGameActionStatus};
use tokio::{
    sync::{mpsc, oneshot},
    task::JoinHandle,
};
use zeroize::{Zeroize, Zeroizing};

use crate::{
    credentials::CredentialStore,
    logging,
    settings::SettingsStore,
    snapshot::{ConnectionStatus, MonitoringSnapshot},
    state::{CurrentState, FrameAccept},
};

pub const TELEMETRY_ADDR: &str = "127.0.0.1:2942";
const TEST_TIMEOUT: Duration = Duration::from_secs(10);
const STABLE_STREAM_AFTER: Duration = Duration::from_secs(30);

enum WorkerCommand {
    Connect,
    Disconnect,
    Shutdown,
    TestPassphrase {
        stored: Zeroizing<String>,
        respond_to: oneshot::Sender<Result<(), String>>,
    },
}

#[derive(Clone)]
pub struct TelemetryWorker {
    state: Arc<Mutex<CurrentState>>,
    settings: SettingsStore,
    credentials: CredentialStore,
    commands: mpsc::UnboundedSender<WorkerCommand>,
}

impl TelemetryWorker {
    pub fn new(settings: SettingsStore, credentials: CredentialStore) -> Self {
        let state = Arc::new(Mutex::new(CurrentState::default()));
        let (commands, receiver) = mpsc::unbounded_channel();
        tauri::async_runtime::spawn(supervisor(
            receiver,
            Arc::clone(&state),
            settings.clone(),
            credentials,
            TELEMETRY_ADDR.to_string(),
            false,
        ));
        Self {
            state,
            settings,
            credentials,
            commands,
        }
    }

    fn lock_state(&self) -> MutexGuard<'_, CurrentState> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn connect(&self) {
        logging::event("connect_requested");
        let _ = self.commands.send(WorkerCommand::Connect);
    }

    pub fn disconnect(&self) {
        logging::event("disconnect_requested");
        let _ = self.commands.send(WorkerCommand::Disconnect);
    }

    pub fn shutdown(&self) {
        let _ = self.commands.send(WorkerCommand::Shutdown);
    }

    pub fn snapshot(&self) -> MonitoringSnapshot {
        let unix_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |duration| duration.as_millis() as u64);
        let settings = self.settings.get();
        self.lock_state()
            .snapshot(&settings, Instant::now(), unix_ms)
    }

    pub fn set_passphrase(&self, mut passphrase: String) -> Result<(), String> {
        let result = self.credentials.set(&passphrase);
        passphrase.zeroize();
        result.map_err(str::to_string)?;
        self.connect();
        Ok(())
    }

    pub fn clear_passphrase(&self) -> Result<(), String> {
        self.credentials.clear().map_err(str::to_string)?;
        self.disconnect();
        Ok(())
    }

    pub fn credential_configured(&self) -> Result<bool, String> {
        self.credentials.configured().map_err(str::to_string)
    }

    pub async fn test_saved_passphrase(&self) -> Result<(), String> {
        let stored = self
            .credentials
            .get()
            .map_err(str::to_string)?
            .ok_or_else(|| "PASSPHRASE_REQUIRED".to_string())?;
        let (respond_to, response) = oneshot::channel();
        if self
            .commands
            .send(WorkerCommand::TestPassphrase { stored, respond_to })
            .is_err()
        {
            return Err("WORKER_STOPPED".to_string());
        }
        response.await.map_err(|_| "WORKER_STOPPED".to_string())?
    }
}

async fn stop_active(active: &mut Option<JoinHandle<()>>) {
    if let Some(task) = active.take() {
        task.abort();
        let _ = task.await;
    }
}

fn spawn_connection(
    state: &Arc<Mutex<CurrentState>>,
    settings: &SettingsStore,
    addr: String,
    stored: Zeroizing<String>,
) -> JoinHandle<()> {
    let task_state = Arc::clone(state);
    let task_settings = settings.clone();
    tokio::spawn(async move {
        connection_loop(task_state, task_settings, &addr, stored).await;
    })
}

async fn supervisor(
    mut commands: mpsc::UnboundedReceiver<WorkerCommand>,
    state: Arc<Mutex<CurrentState>>,
    settings: SettingsStore,
    credentials: CredentialStore,
    addr: String,
    mut desired_connected: bool,
) {
    let mut active: Option<JoinHandle<()>> = None;
    while let Some(command) = commands.recv().await {
        match command {
            WorkerCommand::Connect => {
                desired_connected = true;
                stop_active(&mut active).await;
                match credentials.get() {
                    Ok(Some(passphrase)) => {
                        set_connection(&state, ConnectionStatus::Connecting, None);
                        active = Some(spawn_connection(
                            &state,
                            &settings,
                            addr.clone(),
                            passphrase,
                        ));
                    }
                    Ok(None) => set_connection(
                        &state,
                        ConnectionStatus::AuthRequired,
                        Some("CREDENTIAL_MISSING"),
                    ),
                    Err(code) => set_connection(&state, ConnectionStatus::Error, Some(code)),
                }
            }
            WorkerCommand::Disconnect => {
                desired_connected = false;
                stop_active(&mut active).await;
                set_connection(&state, ConnectionStatus::Offline, None);
            }
            WorkerCommand::Shutdown => {
                stop_active(&mut active).await;
                set_connection(&state, ConnectionStatus::Offline, None);
                break;
            }
            WorkerCommand::TestPassphrase { stored, respond_to } => {
                let resume = desired_connected;
                stop_active(&mut active).await;
                set_connection(
                    &state,
                    ConnectionStatus::Connecting,
                    Some("CREDENTIAL_TEST"),
                );
                let result = probe_stored_with_timeout(&addr, &stored, TEST_TIMEOUT).await;
                let succeeded = result.is_ok();
                let failure = result.as_ref().err().cloned();
                let _ = respond_to.send(result);

                if resume && succeeded {
                    active = Some(spawn_connection(&state, &settings, addr.clone(), stored));
                } else {
                    desired_connected = false;
                    if resume {
                        match failure.as_deref() {
                            Some("UNAUTHENTICATED") => set_connection(
                                &state,
                                ConnectionStatus::AuthRequired,
                                Some("UNAUTHENTICATED"),
                            ),
                            Some("PASSPHRASE_INVALID") => set_connection(
                                &state,
                                ConnectionStatus::AuthRequired,
                                Some("PASSPHRASE_INVALID"),
                            ),
                            Some("PASSPHRASE_REQUIRED") => set_connection(
                                &state,
                                ConnectionStatus::AuthRequired,
                                Some("PASSPHRASE_REQUIRED"),
                            ),
                            Some("CONNECT_ERROR") => set_connection(
                                &state,
                                ConnectionStatus::Error,
                                Some("CONNECT_ERROR"),
                            ),
                            Some("CREDENTIAL_TEST_TIMEOUT") => set_connection(
                                &state,
                                ConnectionStatus::Error,
                                Some("CREDENTIAL_TEST_TIMEOUT"),
                            ),
                            _ => set_connection(
                                &state,
                                ConnectionStatus::Error,
                                Some("CREDENTIAL_TEST_ERROR"),
                            ),
                        }
                    } else {
                        set_connection(&state, ConnectionStatus::Offline, None);
                    }
                }
            }
        }
    }
}

async fn probe_stored(addr: &str, stored: &Zeroizing<String>) -> Result<(), String> {
    let parsed = Passphrase::parse(stored).map_err(|_| "PASSPHRASE_INVALID".to_string())?;
    let passphrase = parsed.ok_or_else(|| "PASSPHRASE_REQUIRED".to_string())?;
    probe_stream(addr, &passphrase).await
}

async fn probe_stored_with_timeout(
    addr: &str,
    stored: &Zeroizing<String>,
    limit: Duration,
) -> Result<(), String> {
    match tokio::time::timeout(limit, probe_stored(addr, stored)).await {
        Ok(result) => result,
        Err(_) => Err("CREDENTIAL_TEST_TIMEOUT".to_string()),
    }
}

fn set_connection(
    state: &Arc<Mutex<CurrentState>>,
    status: ConnectionStatus,
    detail: Option<&'static str>,
) {
    if let Some(code) = detail {
        logging::event(code);
    }
    state
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .set_connection(status, detail, Instant::now());
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum EndReason {
    Retry,
    AuthRequired,
}

fn next_backoff_attempt(attempt: u32, progress_elapsed: Option<Duration>) -> u32 {
    if progress_elapsed.is_some_and(|elapsed| elapsed >= STABLE_STREAM_AFTER) {
        0
    } else {
        attempt
    }
}

fn stream_outcome(
    reason: EndReason,
    progress_started_at: Option<Instant>,
) -> (EndReason, Option<Duration>) {
    (reason, progress_started_at.map(|started| started.elapsed()))
}

async fn connection_loop(
    state: Arc<Mutex<CurrentState>>,
    settings: SettingsStore,
    addr: &str,
    stored: Zeroizing<String>,
) {
    let parsed = Passphrase::parse(&stored);
    drop(stored);
    let passphrase = match parsed {
        Ok(Some(passphrase)) => passphrase,
        Ok(None) => {
            set_connection(
                &state,
                ConnectionStatus::AuthRequired,
                Some("PASSPHRASE_REQUIRED"),
            );
            return;
        }
        Err(_) => {
            set_connection(
                &state,
                ConnectionStatus::AuthRequired,
                Some("PASSPHRASE_INVALID"),
            );
            return;
        }
    };

    let mut attempt = 0u32;
    loop {
        set_connection(&state, ConnectionStatus::Connecting, None);
        let (reason, progress_elapsed) = run_single(&state, addr, &passphrase).await;
        attempt = next_backoff_attempt(attempt, progress_elapsed);
        if reason == EndReason::AuthRequired || !settings.get().reconnect {
            break;
        }
        let delay = backoff_delay(attempt);
        attempt = attempt.saturating_add(1);
        tokio::time::sleep(delay).await;
    }
}

async fn run_single(
    state: &Arc<Mutex<CurrentState>>,
    addr: &str,
    passphrase: &Passphrase,
) -> (EndReason, Option<Duration>) {
    let link = match connect(addr, Some(passphrase)).await {
        Ok(link) => link,
        Err(_) => {
            set_connection(state, ConnectionStatus::Offline, Some("CONNECT_ERROR"));
            return (EndReason::Retry, None);
        }
    };
    set_connection(state, ConnectionStatus::Connecting, Some("STREAM_PENDING"));
    let mut client = service_client(&link);
    let mut stream = match client.telemetry_stream(TelemetryStreamRequest {}).await {
        Ok(response) => response.into_inner(),
        Err(status) if status.code() == tonic::Code::Unauthenticated => {
            set_connection(
                state,
                ConnectionStatus::AuthRequired,
                Some("UNAUTHENTICATED"),
            );
            return (EndReason::AuthRequired, None);
        }
        Err(_) => {
            set_connection(state, ConnectionStatus::Error, Some("STREAM_OPEN_ERROR"));
            return (EndReason::Retry, None);
        }
    };

    let mut progress_started_at = None;
    loop {
        match stream.message().await {
            Ok(Some(frame)) => {
                if progress_started_at.is_none() {
                    set_connection(state, ConnectionStatus::Connected, None);
                }
                let accepted = state
                    .lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .push_frame(frame, Instant::now());
                if accepted == FrameAccept::Accepted && progress_started_at.is_none() {
                    progress_started_at = Some(Instant::now());
                }
            }
            Ok(None) => {
                set_connection(state, ConnectionStatus::Offline, Some("STREAM_CLOSED"));
                return stream_outcome(EndReason::Retry, progress_started_at);
            }
            Err(status) if status.code() == tonic::Code::Unauthenticated => {
                set_connection(
                    state,
                    ConnectionStatus::AuthRequired,
                    Some("UNAUTHENTICATED"),
                );
                return stream_outcome(EndReason::AuthRequired, progress_started_at);
            }
            Err(_) => {
                set_connection(state, ConnectionStatus::Error, Some("STREAM_ERROR"));
                return stream_outcome(EndReason::Retry, progress_started_at);
            }
        }
    }
}

async fn probe_stream(addr: &str, passphrase: &Passphrase) -> Result<(), String> {
    let link = connect(addr, Some(passphrase))
        .await
        .map_err(|_| "CONNECT_ERROR".to_string())?;
    let mut client = service_client(&link);
    let mut stream = client
        .telemetry_stream(TelemetryStreamRequest {})
        .await
        .map_err(|status| {
            if status.code() == tonic::Code::Unauthenticated {
                "UNAUTHENTICATED".to_string()
            } else {
                "STREAM_OPEN_ERROR".to_string()
            }
        })?
        .into_inner();
    match stream.message().await {
        Ok(Some(_)) => Ok(()),
        Ok(None) => Err("STREAM_CLOSED".to_string()),
        Err(status) if status.code() == tonic::Code::Unauthenticated => {
            Err("UNAUTHENTICATED".to_string())
        }
        Err(_) => Err("STREAM_ERROR".to_string()),
    }
}

/// Code stable d'un statut `TriggerGameAction` renvoyé par le jeu.
pub fn trigger_status_code(status: TriggerGameActionStatus) -> &'static str {
    match status {
        TriggerGameActionStatus::Ok => "TRIGGER_OK",
        TriggerGameActionStatus::UnknownAction => "TRIGGER_UNKNOWN_ACTION",
        TriggerGameActionStatus::MapInactive => "TRIGGER_MAP_INACTIVE",
        TriggerGameActionStatus::RateLimited => "TRIGGER_RATE_LIMITED",
        TriggerGameActionStatus::Failed => "TRIGGER_FAILED",
        TriggerGameActionStatus::HoldNotAllowed => "TRIGGER_HOLD_NOT_ALLOWED",
        TriggerGameActionStatus::Filtered => "TRIGGER_FILTERED",
        TriggerGameActionStatus::Unspecified => "TRIGGER_UNSPECIFIED",
    }
}

/// Déclenche UNE action du jeu via `TriggerGameAction` sur une connexion
/// éphémère dédiée (jamais sur le lien du stream de télémétrie, qui reste
/// strictement en lecture seule). Réservé au chemin « commandes vocales » :
/// l'action a déjà été validée contre l'allowlist fixe de `commands` et le
/// seuil de confiance. Un statut de refus du jeu est un résultat, pas une
/// erreur de transport.
pub async fn trigger_action(
    addr: &str,
    stored: &Zeroizing<String>,
    action: &str,
) -> Result<TriggerGameActionStatus, String> {
    let parsed = Passphrase::parse(stored).map_err(|_| "PASSPHRASE_INVALID".to_string())?;
    let passphrase = parsed.ok_or_else(|| "PASSPHRASE_REQUIRED".to_string())?;
    let link = connect(addr, Some(&passphrase))
        .await
        .map_err(|error| match error {
            ClientError::Unauthenticated => "UNAUTHENTICATED".to_string(),
            _ => "GAME_CONNECT_ERROR".to_string(),
        })?;
    trigger_game_action(&link, action, None)
        .await
        .map_err(|error| match error {
            ClientError::Unauthenticated => "UNAUTHENTICATED".to_string(),
            _ => "GAME_TRIGGER_ERROR".to_string(),
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::{Settings, SettingsStore};
    use sc_telemetry_mock::{sample_frames, MockServer};
    use sc_telemetry_proto::v1::FrameHeader;

    fn numbered_frames(count: usize) -> Vec<sc_telemetry_proto::v1::TelemetryStreamResponse> {
        let mut frames = sample_frames(count);
        for (index, frame) in frames.iter_mut().enumerate() {
            frame.header = Some(FrameHeader {
                sequence: index as u64 + 1,
                ..FrameHeader::default()
            });
        }
        frames
    }

    fn assert_no_action_calls(mock: &MockServer) {
        let counters = mock.counters();
        assert!(counters.list_actions_calls.is_empty());
        assert!(counters.trigger_calls.is_empty());
    }

    fn test_settings(reconnect: bool) -> SettingsStore {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock")
            .as_nanos();
        let store = SettingsStore::load(
            std::env::temp_dir()
                .join(format!("sc-monitoring-telemetry-{nonce}"))
                .join("settings.json"),
        )
        .expect("temporary settings");
        let mut settings = store.get();
        settings.reconnect = reconnect;
        store.update(settings).expect("reconnect setting");
        store
    }

    #[test]
    fn backoff_resets_only_after_thirty_seconds_of_progress() {
        assert_eq!(next_backoff_attempt(4, None), 4);
        assert_eq!(
            next_backoff_attempt(4, Some(STABLE_STREAM_AFTER - Duration::from_millis(1))),
            4
        );
        assert_eq!(next_backoff_attempt(4, Some(STABLE_STREAM_AFTER)), 0);
    }

    #[tokio::test]
    async fn mock_stream_is_read_only_and_publishes_the_latest_frame() {
        let mock = MockServer::builder()
            .frames(numbered_frames(3))
            .interval(Duration::from_millis(10))
            .passphrase("mock")
            .actions([("v_lights", "lights_controller")])
            .hang()
            .start()
            .await;
        let state = Arc::new(Mutex::new(CurrentState::default()));
        let passphrase = Passphrase::parse("mock").expect("valid").expect("present");
        let task_state = Arc::clone(&state);
        let addr = mock.addr().to_string();
        let task = tokio::spawn(async move { run_single(&task_state, &addr, &passphrase).await });

        let mut observed = None;
        for _ in 0..100 {
            tokio::time::sleep(Duration::from_millis(10)).await;
            let snapshot = state
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .snapshot(&Settings::default(), Instant::now(), 0);
            if snapshot.frame_sequence.is_some() {
                observed = Some(snapshot);
                break;
            }
        }
        let observed = observed.expect("a mock frame");
        assert!(observed.frame_sequence.is_some());
        assert_eq!(observed.connection, ConnectionStatus::Connected);
        assert_eq!(observed.connection_detail, None);
        task.abort();
        let _ = task.await;
        assert_eq!(mock.counters().stream_opens, 1);
        assert_no_action_calls(&mock);
        mock.shutdown().await;
    }

    #[tokio::test]
    async fn trigger_action_fires_an_allowlisted_action_on_an_ephemeral_link() {
        let mock = MockServer::builder()
            .passphrase("mock")
            .actions([("v_lights", "lights_controller")])
            .start()
            .await;
        let stored = Zeroizing::new("mock".to_string());
        let status = trigger_action(&mock.addr().to_string(), &stored, "v_lights")
            .await
            .expect("trigger");
        assert_eq!(status, TriggerGameActionStatus::Ok);
        assert_eq!(trigger_status_code(status), "TRIGGER_OK");
        assert_eq!(mock.counters().trigger_calls, vec!["v_lights".to_string()]);
        // La connexion éphémère ne doit ouvrir aucun stream de télémétrie.
        assert_eq!(mock.counters().stream_opens, 0);
        mock.shutdown().await;
    }

    #[tokio::test]
    async fn trigger_action_surfaces_the_game_refusal_status() {
        let mock = MockServer::builder()
            .passphrase("mock")
            .actions([("v_lights", "lights_controller")])
            .trigger_status_for("v_lights", TriggerGameActionStatus::RateLimited)
            .start()
            .await;
        let stored = Zeroizing::new("mock".to_string());
        let status = trigger_action(&mock.addr().to_string(), &stored, "v_lights")
            .await
            .expect("trigger");
        assert_eq!(status, TriggerGameActionStatus::RateLimited);
        assert_eq!(trigger_status_code(status), "TRIGGER_RATE_LIMITED");
        mock.shutdown().await;
    }

    #[tokio::test]
    async fn trigger_action_rejects_a_wrong_passphrase() {
        let mock = MockServer::builder()
            .passphrase("mock")
            .actions([("v_lights", "lights_controller")])
            .start()
            .await;
        let stored = Zeroizing::new("wrong".to_string());
        let error = trigger_action(&mock.addr().to_string(), &stored, "v_lights")
            .await
            .expect_err("wrong passphrase");
        assert_eq!(error, "UNAUTHENTICATED");
        assert!(mock.counters().trigger_calls.is_empty());
        mock.shutdown().await;
    }

    #[tokio::test]
    async fn end_stream_marks_the_connection_offline() {
        let mock = MockServer::builder()
            .frames(numbered_frames(1))
            .interval(Duration::from_millis(10))
            .passphrase("mock")
            .end_stream()
            .start()
            .await;
        let state = Arc::new(Mutex::new(CurrentState::default()));
        let passphrase = Passphrase::parse("mock").expect("valid").expect("present");
        let (reason, progress_elapsed) = tokio::time::timeout(
            Duration::from_secs(5),
            run_single(&state, &mock.addr().to_string(), &passphrase),
        )
        .await
        .expect("stream timeout");

        assert_eq!(reason, EndReason::Retry);
        assert!(progress_elapsed.is_some());
        let snapshot = state
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .snapshot(&Settings::default(), Instant::now(), 0);
        assert_eq!(snapshot.connection, ConnectionStatus::Offline);
        assert_eq!(snapshot.connection_detail, Some("STREAM_CLOSED"));
        assert_no_action_calls(&mock);
        mock.shutdown().await;
    }

    #[tokio::test]
    async fn aborted_stream_preserves_an_error_status() {
        let mock = MockServer::builder()
            .frames(numbered_frames(1))
            .interval(Duration::from_millis(10))
            .passphrase("mock")
            .abort()
            .start()
            .await;
        let state = Arc::new(Mutex::new(CurrentState::default()));
        let passphrase = Passphrase::parse("mock").expect("valid").expect("present");
        let (reason, progress_elapsed) = tokio::time::timeout(
            Duration::from_secs(5),
            run_single(&state, &mock.addr().to_string(), &passphrase),
        )
        .await
        .expect("stream timeout");

        assert_eq!(reason, EndReason::Retry);
        assert!(progress_elapsed.is_some());
        let snapshot = state
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .snapshot(&Settings::default(), Instant::now(), 0);
        assert_eq!(snapshot.connection, ConnectionStatus::Error);
        assert_eq!(snapshot.connection_detail, Some("STREAM_ERROR"));
        assert_no_action_calls(&mock);
        mock.shutdown().await;
    }

    #[tokio::test]
    async fn unavailable_service_is_offline() {
        let mock = MockServer::builder()
            .frames(numbered_frames(1))
            .passphrase("mock")
            .hang()
            .start()
            .await;
        let addr = mock.addr().to_string();
        mock.shutdown().await;
        let state = Arc::new(Mutex::new(CurrentState::default()));
        let passphrase = Passphrase::parse("mock").expect("valid").expect("present");
        let (reason, progress_elapsed) = tokio::time::timeout(
            Duration::from_secs(5),
            run_single(&state, &addr, &passphrase),
        )
        .await
        .expect("connection timeout");

        assert_eq!(reason, EndReason::Retry);
        assert!(progress_elapsed.is_none());
        let snapshot = state
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .snapshot(&Settings::default(), Instant::now(), 0);
        assert_eq!(snapshot.connection, ConnectionStatus::Offline);
        assert_eq!(snapshot.connection_detail, Some("CONNECT_ERROR"));
    }

    #[tokio::test]
    async fn reconnect_false_stops_after_one_stream() {
        let mock = MockServer::builder()
            .frames(numbered_frames(1))
            .interval(Duration::from_millis(10))
            .passphrase("mock")
            .end_stream()
            .start()
            .await;
        let state = Arc::new(Mutex::new(CurrentState::default()));
        let addr = mock.addr().to_string();
        tokio::time::timeout(
            Duration::from_secs(5),
            connection_loop(
                state,
                test_settings(false),
                &addr,
                Zeroizing::new("mock".to_string()),
            ),
        )
        .await
        .expect("connection loop timeout");

        assert_eq!(mock.counters().stream_opens, 1);
        assert_no_action_calls(&mock);
        mock.shutdown().await;
    }

    #[tokio::test]
    async fn short_flapping_streams_increase_reconnect_backoff() {
        let mock = MockServer::builder()
            .frames(numbered_frames(1))
            .interval(Duration::from_millis(10))
            .passphrase("mock")
            .end_stream()
            .start()
            .await;
        let state = Arc::new(Mutex::new(CurrentState::default()));
        let addr = mock.addr().to_string();
        let task = tokio::spawn(async move {
            connection_loop(
                state,
                test_settings(true),
                &addr,
                Zeroizing::new("mock".to_string()),
            )
            .await;
        });

        mock.wait_for_stream_opens(1, Duration::from_secs(5)).await;
        mock.wait_for_stream_opens(2, Duration::from_secs(5)).await;
        let second_open = Instant::now();
        mock.wait_for_stream_opens(3, Duration::from_secs(5)).await;
        let second_delay = second_open.elapsed();
        task.abort();
        let _ = task.await;

        assert!(
            second_delay >= Duration::from_millis(1_400),
            "le backoff est resté au premier niveau : {second_delay:?}"
        );
        assert_no_action_calls(&mock);
        mock.shutdown().await;
    }

    #[tokio::test]
    async fn credential_probe_timeout_covers_the_stream_wait() {
        let mock = MockServer::builder()
            .passphrase("mock")
            .hang()
            .start()
            .await;
        let stored = Zeroizing::new("mock".to_string());
        let result = probe_stored_with_timeout(
            &mock.addr().to_string(),
            &stored,
            Duration::from_millis(250),
        )
        .await;

        assert_eq!(result, Err("CREDENTIAL_TEST_TIMEOUT".to_string()));
        assert_eq!(mock.counters().stream_opens, 1);
        assert_no_action_calls(&mock);
        mock.shutdown().await;
    }

    #[tokio::test]
    async fn supervised_credential_test_uses_mock_without_action_rpc() {
        let mock = MockServer::builder()
            .frames(numbered_frames(1))
            .passphrase("mock")
            .actions([("v_lights", "lights_controller")])
            .hang()
            .start()
            .await;
        let state = Arc::new(Mutex::new(CurrentState::default()));
        let (commands, receiver) = mpsc::unbounded_channel();
        let task = tokio::spawn(supervisor(
            receiver,
            Arc::clone(&state),
            test_settings(false),
            CredentialStore,
            mock.addr().to_string(),
            false,
        ));
        let (respond_to, response) = oneshot::channel();
        assert!(commands
            .send(WorkerCommand::TestPassphrase {
                stored: Zeroizing::new("mock".to_string()),
                respond_to,
            })
            .is_ok());
        let result = tokio::time::timeout(Duration::from_secs(5), response)
            .await
            .expect("probe timeout")
            .expect("response channel");
        assert_eq!(result, Ok(()));
        assert_eq!(mock.counters().stream_opens, 1);
        assert_no_action_calls(&mock);
        assert!(commands.send(WorkerCommand::Shutdown).is_ok());
        tokio::time::timeout(Duration::from_secs(5), task)
            .await
            .expect("supervisor timeout")
            .expect("supervisor join");
        mock.shutdown().await;
    }

    #[tokio::test]
    async fn wrong_passphrase_stops_without_action_rpc() {
        let mock = MockServer::builder()
            .frames(numbered_frames(1))
            .passphrase("mock")
            .hang()
            .start()
            .await;
        let state = Arc::new(Mutex::new(CurrentState::default()));
        let passphrase = Passphrase::parse("wrong").expect("valid").expect("present");
        let (reason, _) = tokio::time::timeout(
            Duration::from_secs(5),
            run_single(&state, &mock.addr().to_string(), &passphrase),
        )
        .await
        .expect("authentication timeout");
        assert_eq!(reason, EndReason::AuthRequired);
        assert_no_action_calls(&mock);
        mock.shutdown().await;
    }
}

use std::{
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use sc_telemetry_client::{backoff_delay, connect, service_client, Passphrase};
use sc_telemetry_proto::v1::TelemetryStreamRequest;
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
                let result = probe_stored(&addr, &stored).await;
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
        let (reason, received_frame) = run_single(&state, addr, &passphrase).await;
        if received_frame {
            attempt = 0;
        }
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
) -> (EndReason, bool) {
    let link = match connect(addr, Some(passphrase)).await {
        Ok(link) => link,
        Err(_) => {
            set_connection(state, ConnectionStatus::Error, Some("CONNECT_ERROR"));
            return (EndReason::Retry, false);
        }
    };
    set_connection(state, ConnectionStatus::Connected, Some("STREAM_PENDING"));
    let mut client = service_client(&link);
    let mut stream = match client.telemetry_stream(TelemetryStreamRequest {}).await {
        Ok(response) => response.into_inner(),
        Err(status) if status.code() == tonic::Code::Unauthenticated => {
            set_connection(
                state,
                ConnectionStatus::AuthRequired,
                Some("UNAUTHENTICATED"),
            );
            return (EndReason::AuthRequired, false);
        }
        Err(_) => {
            set_connection(state, ConnectionStatus::Error, Some("STREAM_OPEN_ERROR"));
            return (EndReason::Retry, false);
        }
    };

    let mut received_frame = false;
    loop {
        match stream.message().await {
            Ok(Some(frame)) => {
                let accepted = state
                    .lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .push_frame(frame, Instant::now());
                if !received_frame && accepted == FrameAccept::Accepted {
                    set_connection(state, ConnectionStatus::Connected, None);
                }
                received_frame = true;
            }
            Ok(None) => {
                set_connection(state, ConnectionStatus::Error, Some("STREAM_CLOSED"));
                return (EndReason::Retry, received_frame);
            }
            Err(status) if status.code() == tonic::Code::Unauthenticated => {
                set_connection(
                    state,
                    ConnectionStatus::AuthRequired,
                    Some("UNAUTHENTICATED"),
                );
                return (EndReason::AuthRequired, received_frame);
            }
            Err(_) => {
                set_connection(state, ConnectionStatus::Error, Some("STREAM_ERROR"));
                return (EndReason::Retry, received_frame);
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
    match tokio::time::timeout(TEST_TIMEOUT, stream.message()).await {
        Ok(Ok(Some(_))) => Ok(()),
        Ok(Ok(None)) => Err("STREAM_CLOSED".to_string()),
        Ok(Err(status)) if status.code() == tonic::Code::Unauthenticated => {
            Err("UNAUTHENTICATED".to_string())
        }
        Ok(Err(_)) => Err("STREAM_ERROR".to_string()),
        Err(_) => Err("STREAM_TIMEOUT".to_string()),
    }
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

    fn test_settings() -> SettingsStore {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock")
            .as_nanos();
        SettingsStore::load(
            std::env::temp_dir()
                .join(format!("sc-monitoring-telemetry-{nonce}"))
                .join("settings.json"),
        )
        .expect("temporary settings")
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
        assert_eq!(observed.connection_detail, None);
        task.abort();
        let _ = task.await;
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
            test_settings(),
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

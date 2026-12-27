mod context;

use std::{
    io,
    time::{Duration, Instant},
};

use sc_field_catalog::{field, format, Surface, NO_DATA};
use sc_telemetry_client::{connect, service_client, Link, Passphrase};
use sc_telemetry_mock::{sample_frame_heart_rate, sample_frames, MockServer};
use sc_telemetry_proto::v1::{
    game_telemetry_service_client::GameTelemetryServiceClient, FrameHeader, TelemetryStreamRequest,
    TelemetryStreamResponse,
};
use tonic::Streaming;

const PASSPHRASE: &str = "mock";
type BoxError = Box<dyn std::error::Error>;
type Client = GameTelemetryServiceClient<Link>;

fn io_error(message: &'static str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, message)
}

fn numbered_frames(count: usize) -> Vec<TelemetryStreamResponse> {
    let mut frames = sample_frames(count);
    for (index, frame) in frames.iter_mut().enumerate() {
        frame.header = Some(FrameHeader {
            sequence: index as u64 + 1,
            game_time_unix_ms: index as i64,
            ..FrameHeader::default()
        });
    }
    frames
}

fn sequence(frame: &TelemetryStreamResponse) -> Option<u64> {
    frame.header.as_ref().map(|header| header.sequence)
}

async fn open_stream(
    addr: &str,
    passphrase: &str,
) -> Result<(Client, Streaming<TelemetryStreamResponse>), BoxError> {
    let Some(passphrase) = Passphrase::parse(passphrase)? else {
        return Err(io_error("passphrase vide").into());
    };
    let link = connect(addr, Some(&passphrase)).await?;
    let mut client = service_client(&link);
    let stream = client
        .telemetry_stream(TelemetryStreamRequest {})
        .await?
        .into_inner();
    Ok((client, stream))
}

fn assert_no_action_calls(mock: &MockServer) {
    let counters = mock.counters();
    assert!(
        counters.list_actions_calls.is_empty(),
        "ListTriggerableActions ne doit jamais être appelé: {counters:?}"
    );
    assert!(
        counters.trigger_calls.is_empty(),
        "TriggerGameAction ne doit jamais être appelé: {counters:?}"
    );
}

async fn read_three(addr: &str, label: &str) -> Result<Vec<TelemetryStreamResponse>, BoxError> {
    let (_client, mut stream) = open_stream(addr, PASSPHRASE).await?;
    let mut frames = Vec::new();
    for _ in 0..3 {
        let frame = tokio::time::timeout(Duration::from_secs(5), stream.message())
            .await??
            .ok_or_else(|| io_error("stream terminé avant trois frames"))?;
        frames.push(frame);
    }

    let sequences: Vec<u64> = frames.iter().filter_map(sequence).collect();
    let rates: Vec<f32> = frames.iter().filter_map(sample_frame_heart_rate).collect();
    assert_eq!(sequences, vec![1, 2, 3], "{label}: séquences incorrectes");
    assert_eq!(
        rates,
        vec![60.0, 61.0, 62.0],
        "{label}: valeurs incorrectes"
    );
    println!("{label}: sequences={sequences:?}, heart_rates={rates:?}");
    Ok(frames)
}

async fn check_two_clients() -> Result<(), BoxError> {
    let mock = MockServer::builder()
        .frames(numbered_frames(3))
        .interval(Duration::from_millis(10))
        .passphrase(PASSPHRASE)
        .actions([("v_lights", "lights_controller")])
        .hang()
        .start()
        .await;
    let addr = mock.addr().to_string();

    let (first, second) =
        tokio::join!(read_three(&addr, "client A"), read_three(&addr, "client B"));
    let frames = first?;
    second?;

    assert_eq!(mock.counters().stream_opens, 2);
    assert_no_action_calls(&mock);

    let definition = field("heart_rate").expect("heart_rate dans le catalogue");
    let text = definition.read(&frames[0]).map_or_else(
        || NO_DATA.to_owned(),
        |value| format(definition, value, Surface::Title),
    );
    assert!(text.contains("60"), "format catalogue inattendu: {text}");
    println!("CATALOGUE OK: heart_rate={text}");
    println!("COEXISTENCE MOCK OK: deux streams, zéro RPC d’action");

    mock.shutdown().await;
    Ok(())
}

async fn check_wrong_passphrase() -> Result<(), BoxError> {
    let mock = MockServer::builder()
        .frames(numbered_frames(1))
        .passphrase(PASSPHRASE)
        .hang()
        .start()
        .await;

    match open_stream(&mock.addr().to_string(), "wrong").await {
        Err(error) => {
            let status = error
                .downcast_ref::<tonic::Status>()
                .ok_or_else(|| io_error("erreur gRPC inattendue"))?;
            assert_eq!(status.code(), tonic::Code::Unauthenticated);
        }
        Ok((client, mut stream)) => {
            let message = tokio::time::timeout(Duration::from_secs(5), stream.message()).await;
            match message {
                Ok(Err(status)) => assert_eq!(status.code(), tonic::Code::Unauthenticated),
                Ok(Ok(Some(_))) => {
                    panic!("une frame ne doit pas être reçue avec une mauvaise passphrase")
                }
                Ok(Ok(None)) => panic!("le stream s’est terminé sans UNAUTHENTICATED"),
                Err(_) => panic!("le stream n’a pas signalé UNAUTHENTICATED dans le délai"),
            }
            drop(stream);
            drop(client);
        }
    }

    assert_no_action_calls(&mock);
    println!("AUTH OK: mauvaise passphrase refusée avec UNAUTHENTICATED");

    mock.shutdown().await;
    Ok(())
}

async fn check_stale_hang() -> Result<(), BoxError> {
    let mock = MockServer::builder()
        .frames(numbered_frames(1))
        .interval(Duration::from_millis(10))
        .passphrase(PASSPHRASE)
        .hang()
        .start()
        .await;
    let (client, mut stream) = open_stream(&mock.addr().to_string(), PASSPHRASE).await?;

    let first = tokio::time::timeout(Duration::from_secs(5), stream.message())
        .await??
        .ok_or_else(|| io_error("première frame absente"))?;
    assert_eq!(sequence(&first), Some(1));

    let started = Instant::now();
    let no_frame = tokio::time::timeout(Duration::from_secs(5), stream.message()).await;
    assert!(
        no_frame.is_err(),
        "Hang doit garder le stream ouvert sans frame"
    );
    assert!(started.elapsed() >= Duration::from_secs(5));

    let still_open = tokio::time::timeout(Duration::from_millis(50), stream.message()).await;
    assert!(still_open.is_err(), "le stream Hang doit rester ouvert");
    assert_no_action_calls(&mock);
    println!(
        "HANG OK: aucune nouvelle frame pendant 5 s, stream toujours ouvert; état STALE applicatif à implémenter"
    );

    drop(stream);
    drop(client);
    mock.shutdown().await;
    Ok(())
}

async fn check_repeated_freeze() -> Result<(), BoxError> {
    let mock = MockServer::builder()
        .frames(numbered_frames(1))
        .interval(Duration::from_millis(20))
        .passphrase(PASSPHRASE)
        .freeze()
        .start()
        .await;
    let (client, mut stream) = open_stream(&mock.addr().to_string(), PASSPHRASE).await?;

    let first = tokio::time::timeout(Duration::from_secs(5), stream.message())
        .await??
        .ok_or_else(|| io_error("première frame absente"))?;
    let second = tokio::time::timeout(Duration::from_secs(5), stream.message())
        .await??
        .ok_or_else(|| io_error("frame répétée absente"))?;

    assert_eq!(sequence(&first), sequence(&second));
    assert_eq!(
        sample_frame_heart_rate(&first),
        sample_frame_heart_rate(&second)
    );
    assert_no_action_calls(&mock);
    println!(
        "FREEZE OK: séquence répétée détectée; minuteur de fraîcheur applicatif à implémenter"
    );

    drop(stream);
    drop(client);
    mock.shutdown().await;
    Ok(())
}

async fn open_live_stream() -> Result<(Client, Streaming<TelemetryStreamResponse>), BoxError> {
    let passphrase = std::env::var("SC_TELEMETRY_PASSPHRASE")
        .map_err(|_| io_error("définir SC_TELEMETRY_PASSPHRASE localement"))?;
    open_stream("127.0.0.1:2942", &passphrase).await
}

async fn check_live() -> Result<(), BoxError> {
    let (client, mut stream) = open_live_stream().await?;

    for index in 0..10 {
        let frame = tokio::time::timeout(Duration::from_secs(15), stream.message())
            .await??
            .ok_or_else(|| io_error("stream réel terminé avant dix frames"))?;
        println!(
            "LIVE frame={} sequence={:?} context={:?}",
            index + 1,
            sequence(&frame),
            context::detect_context(&frame)
        );
    }

    drop(stream);
    drop(client);
    println!(
        "LIVE OK: dix frames lues via TelemetryStream uniquement, sans journalisation du contenu"
    );
    Ok(())
}

#[derive(Debug)]
struct WatchSummary {
    frames: u64,
    raw_changes: u64,
    stable_changes: u64,
    final_context: context::Context,
    elapsed: Duration,
}

async fn watch_stream(
    mut stream: Streaming<TelemetryStreamResponse>,
    duration: Duration,
) -> Result<WatchSummary, BoxError> {
    let started = Instant::now();
    let mut stabilizer = context::Stabilizer::new(context::Context::Unknown, started);
    let mut last_raw_context = context::Context::Unknown;
    let mut stable_context = context::Context::Unknown;
    let mut last_heartbeat = started;
    let mut frames = 0_u64;
    let mut raw_changes = 0_u64;
    let mut stable_changes = 0_u64;

    println!(
        "LIVE WATCH début: durée={:.3}s, stabilisation=250ms",
        duration.as_secs_f64()
    );

    loop {
        let elapsed = started.elapsed();
        if elapsed >= duration {
            break;
        }

        let message = tokio::time::timeout(duration - elapsed, stream.message()).await;
        let frame = match message {
            Err(_) => break,
            Ok(Err(error)) => return Err(error.into()),
            Ok(Ok(None)) => {
                return Err(io_error("stream terminé pendant l’observation continue").into())
            }
            Ok(Ok(Some(frame))) => frame,
        };

        frames += 1;
        let now = Instant::now();
        let raw_context = context::detect_context(&frame);

        if raw_context != last_raw_context {
            raw_changes += 1;
            println!(
                "LIVE WATCH raw t={:.3}s frame={} sequence={:?} context={:?}",
                now.duration_since(started).as_secs_f64(),
                frames,
                sequence(&frame),
                raw_context
            );
            last_raw_context = raw_context;
        }

        let previous_context = stable_context;
        stable_context = stabilizer.push(raw_context, now);
        if stable_context != previous_context {
            stable_changes += 1;
            println!(
                "LIVE WATCH stable t={:.3}s frame={} sequence={:?} context={:?} raw={:?}",
                now.duration_since(started).as_secs_f64(),
                frames,
                sequence(&frame),
                stable_context,
                raw_context
            );
        }

        if now.duration_since(last_heartbeat) >= Duration::from_secs(5) {
            println!(
                "LIVE WATCH heartbeat t={:.3}s frames={} sequence={:?} context={:?} raw={:?}",
                now.duration_since(started).as_secs_f64(),
                frames,
                sequence(&frame),
                stable_context,
                raw_context
            );
            last_heartbeat = now;
        }
    }

    if frames == 0 {
        return Err(io_error("aucune frame reçue pendant l’observation continue").into());
    }

    Ok(WatchSummary {
        frames,
        raw_changes,
        stable_changes,
        final_context: stable_context,
        elapsed: started.elapsed(),
    })
}

async fn check_live_watch(duration: Duration) -> Result<(), BoxError> {
    let (client, stream) = open_live_stream().await?;
    let summary = watch_stream(stream, duration).await?;
    drop(client);

    let reception = summary.frames as f64 / summary.elapsed.as_secs_f64();
    println!(
        "LIVE WATCH OK: durée={:.3}s frames={} changements_bruts={} changements_stabilises={} contexte_final={:?} reception_moyenne={:.2} frames/s",
        summary.elapsed.as_secs_f64(),
        summary.frames,
        summary.raw_changes,
        summary.stable_changes,
        summary.final_context,
        reception
    );
    Ok(())
}

async fn check_watch_transitions() -> Result<(), BoxError> {
    use sc_telemetry_proto::v1::{
        ActorCrewRole, ActorLocomotionState, ActorOperatorMode, GameState,
    };

    let pilot = || {
        context::frame(
            GameState::InGame,
            ActorLocomotionState::Seated,
            ActorCrewRole::Pilot,
            Some(ActorOperatorMode::Flight),
            false,
        )
    };
    let combat = || {
        context::frame(
            GameState::InGame,
            ActorLocomotionState::Seated,
            ActorCrewRole::Pilot,
            Some(ActorOperatorMode::Combat),
            false,
        )
    };

    let mut frames = Vec::new();
    for _ in 0..15 {
        frames.push(pilot());
    }
    for _ in 0..15 {
        frames.push(combat());
    }
    for _ in 0..15 {
        frames.push(pilot());
    }
    for (index, frame) in frames.iter_mut().enumerate() {
        frame.header = Some(FrameHeader {
            sequence: index as u64 + 1,
            game_time_unix_ms: index as i64,
            ..FrameHeader::default()
        });
    }

    let mock = MockServer::builder()
        .frames(frames)
        .interval(Duration::from_millis(20))
        .passphrase(PASSPHRASE)
        .hang()
        .start()
        .await;
    let (client, stream) = open_stream(&mock.addr().to_string(), PASSPHRASE).await?;
    let summary = watch_stream(stream, Duration::from_millis(1500)).await?;
    drop(client);

    assert_eq!(summary.frames, 45, "nombre de frames watch incorrect");
    assert_eq!(
        summary.raw_changes, 3,
        "transitions brutes watch incorrectes"
    );
    assert_eq!(
        summary.stable_changes, 3,
        "transitions stabilisées watch incorrectes"
    );
    assert_eq!(
        summary.final_context,
        context::Context::Pilot,
        "contexte final watch incorrect"
    );
    assert_no_action_calls(&mock);
    println!(
        "WATCH MOCK OK: Pilot -> Combat -> Pilot, {} frames, {} changements bruts, {} stabilisés",
        summary.frames, summary.raw_changes, summary.stable_changes
    );

    mock.shutdown().await;
    Ok(())
}

async fn run_live(args: &[String]) -> Result<bool, BoxError> {
    match args {
        [] => Ok(false),
        [arg] if arg == "--live" => {
            check_live().await?;
            Ok(true)
        }
        [arg] if arg == "--live-watch" => {
            check_live_watch(Duration::from_secs(120)).await?;
            Ok(true)
        }
        [flag, value] if flag == "--live-watch" => {
            let seconds = value
                .parse::<u64>()
                .map_err(|_| io_error("durée watch invalide : utiliser un entier de 1 à 3600"))?;
            if !(1..=3600).contains(&seconds) {
                return Err(
                    io_error("durée watch invalide : utiliser un entier de 1 à 3600").into(),
                );
            }
            check_live_watch(Duration::from_secs(seconds)).await?;
            Ok(true)
        }
        _ => Err(io_error("usage : sans argument, --live ou --live-watch [secondes]").into()),
    }
}

#[tokio::main]
async fn main() -> Result<(), BoxError> {
    println!("=== SC Monitoring M0 — prototype read-only ===");
    let args: Vec<String> = std::env::args().skip(1).collect();
    if run_live(&args).await? {
        return Ok(());
    }

    context::run_checks();
    check_two_clients().await?;
    check_wrong_passphrase().await?;
    check_stale_hang().await?;
    check_repeated_freeze().await?;
    check_watch_transitions().await?;
    println!("M0 OK: tous les scénarios mock implémentés sont passés");
    Ok(())
}

use std::sync::{
    mpsc::{channel, Receiver, Sender},
    Arc, Mutex, MutexGuard, PoisonError,
};
use std::time::Duration;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::Serialize;

use crate::logging;

pub const MAX_CAPTURE_SECONDS: u32 = 30;
pub const MIC_TEST_SECONDS: u32 = 2;
/// L'endpoint de transcription Voxtral attend du 16 kHz mono.
pub const STT_SAMPLE_RATE: u32 = 16_000;

#[derive(Serialize)]
pub struct MicTest {
    pub peak: f32,
    pub duration_ms: u32,
    pub device: String,
}

struct CaptureHandle {
    stop: Sender<()>,
    done: Receiver<Result<Vec<u8>, &'static str>>,
    thread: Option<std::thread::JoinHandle<()>>,
}

#[derive(Default)]
struct CaptureState {
    handle: Option<CaptureHandle>,
}

#[derive(Clone, Default)]
pub struct VoiceCapture {
    inner: Arc<Mutex<CaptureState>>,
}

impl VoiceCapture {
    fn lock(&self) -> MutexGuard<'_, CaptureState> {
        self.inner.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn start(&self, device_name: Option<String>) -> Result<(), &'static str> {
        let mut state = self.lock();
        if state.handle.is_some() {
            return Err("VOICE_CAPTURE_BUSY");
        }
        let (stop_tx, stop_rx) = channel::<()>();
        let (ready_tx, ready_rx) = channel::<Result<(), &'static str>>();
        let (done_tx, done_rx) = channel::<Result<Vec<u8>, &'static str>>();
        let thread = std::thread::spawn(move || {
            let outcome = run_capture(&stop_rx, &ready_tx, device_name);
            let _ = done_tx.send(outcome);
        });
        match ready_rx.recv() {
            Ok(Ok(())) => {
                state.handle = Some(CaptureHandle {
                    stop: stop_tx,
                    done: done_rx,
                    thread: Some(thread),
                });
                Ok(())
            }
            Ok(Err(code)) => {
                let _ = thread.join();
                Err(code)
            }
            Err(_) => {
                let _ = thread.join();
                Err("VOICE_STREAM_ERROR")
            }
        }
    }

    pub fn stop(&self) -> Result<Vec<u8>, &'static str> {
        let handle = {
            let mut state = self.lock();
            state.handle.take().ok_or("VOICE_NOT_CAPTURING")?
        };
        let _ = handle.stop.send(());
        let result = handle.done.recv().unwrap_or(Err("VOICE_STREAM_ERROR"));
        if let Some(thread) = handle.thread {
            let _ = thread.join();
        }
        result
    }
}

struct BuiltStream {
    stream: cpal::Stream,
    samples: Arc<Mutex<Vec<f32>>>,
    sample_rate: u32,
    channels: u16,
    device_label: String,
}

fn select_input_device(name: Option<&str>) -> Result<cpal::Device, &'static str> {
    let host = cpal::default_host();
    match name {
        None => host.default_input_device().ok_or("VOICE_NO_INPUT_DEVICE"),
        Some(name) => host
            .input_devices()
            .map_err(|_| "VOICE_INPUT_CONFIG_ERROR")?
            .find(|device| device.name().is_ok_and(|device_name| device_name == name))
            .ok_or("VOICE_INPUT_DEVICE_NOT_FOUND"),
    }
}

fn build_stream(device_name: Option<&str>) -> Result<BuiltStream, &'static str> {
    let device = select_input_device(device_name)?;
    let device_label = device
        .name()
        .unwrap_or_else(|_| "Défaut système".to_string());
    let supported = device
        .default_input_config()
        .map_err(|_| "VOICE_INPUT_CONFIG_ERROR")?;
    let sample_format = supported.sample_format();
    let config: cpal::StreamConfig = supported.into();
    let sample_rate = config.sample_rate.0;
    let channels = config.channels;
    let max_samples = sample_rate as usize * channels as usize * MAX_CAPTURE_SECONDS as usize;
    let samples = Arc::new(Mutex::new(Vec::<f32>::new()));

    let stream = match sample_format {
        cpal::SampleFormat::F32 => {
            let buffer = Arc::clone(&samples);
            device.build_input_stream(
                &config,
                move |data: &[f32], _| push_samples(&buffer, data, max_samples),
                |_error| logging::event("voice_stream_error"),
                None,
            )
        }
        cpal::SampleFormat::I16 => {
            let buffer = Arc::clone(&samples);
            device.build_input_stream(
                &config,
                move |data: &[i16], _| {
                    let converted: Vec<f32> = data
                        .iter()
                        .map(|sample| *sample as f32 / i16::MAX as f32)
                        .collect();
                    push_samples(&buffer, &converted, max_samples);
                },
                |_error| logging::event("voice_stream_error"),
                None,
            )
        }
        cpal::SampleFormat::U16 => {
            let buffer = Arc::clone(&samples);
            device.build_input_stream(
                &config,
                move |data: &[u16], _| {
                    let converted: Vec<f32> = data
                        .iter()
                        .map(|sample| (*sample as f32 / u16::MAX as f32) * 2.0 - 1.0)
                        .collect();
                    push_samples(&buffer, &converted, max_samples);
                },
                |_error| logging::event("voice_stream_error"),
                None,
            )
        }
        _ => return Err("VOICE_SAMPLE_FORMAT_UNSUPPORTED"),
    }
    .map_err(|_| "VOICE_STREAM_ERROR")?;

    stream.play().map_err(|_| "VOICE_STREAM_ERROR")?;
    Ok(BuiltStream {
        stream,
        samples,
        sample_rate,
        channels,
        device_label,
    })
}

fn run_capture(
    stop_rx: &Receiver<()>,
    ready_tx: &Sender<Result<(), &'static str>>,
    device_name: Option<String>,
) -> Result<Vec<u8>, &'static str> {
    let BuiltStream {
        stream,
        samples,
        sample_rate,
        channels,
        device_label: _,
    } = match build_stream(device_name.as_deref()) {
        Ok(built) => {
            let _ = ready_tx.send(Ok(()));
            built
        }
        Err(code) => {
            let _ = ready_tx.send(Err(code));
            return Err(code);
        }
    };
    let _ = stop_rx.recv();
    drop(stream);
    let guard = samples.lock().unwrap_or_else(PoisonError::into_inner);
    if guard.is_empty() {
        return Err("VOICE_CAPTURE_EMPTY");
    }
    let mono = mix_down_to_mono(&guard, channels);
    let resampled = resample_linear(&mono, sample_rate, STT_SAMPLE_RATE);
    encode_wav_mono(&resampled, STT_SAMPLE_RATE)
}

pub fn test_microphone(device_name: Option<&str>) -> Result<MicTest, &'static str> {
    let built = build_stream(device_name)?;
    std::thread::sleep(Duration::from_secs(u64::from(MIC_TEST_SECONDS)));
    drop(built.stream);
    let guard = built.samples.lock().unwrap_or_else(PoisonError::into_inner);
    let peak = compute_peak(&guard);
    Ok(MicTest {
        peak,
        duration_ms: MIC_TEST_SECONDS * 1000,
        device: built.device_label,
    })
}

pub fn compute_peak(samples: &[f32]) -> f32 {
    samples
        .iter()
        .fold(0.0_f32, |peak, sample| peak.max(sample.abs()))
}

/// Rééchantillonnage linéaire basique, suffisant pour de la voix.
pub fn resample_linear(samples: &[f32], from_rate: u32, to_rate: u32) -> Vec<f32> {
    if from_rate == to_rate || from_rate == 0 || to_rate == 0 || samples.is_empty() {
        return samples.to_vec();
    }
    let ratio = f64::from(from_rate) / f64::from(to_rate);
    let out_len = (samples.len() as f64 / ratio).floor() as usize;
    let last = samples.len() - 1;
    (0..out_len)
        .map(|i| {
            let position = i as f64 * ratio;
            let index = (position.floor() as usize).min(last);
            let frac = (position - index as f64) as f32;
            let a = samples[index];
            let b = samples[(index + 1).min(last)];
            a + (b - a) * frac
        })
        .collect()
}

fn push_samples(buffer: &Arc<Mutex<Vec<f32>>>, data: &[f32], max_samples: usize) {
    let mut guard = buffer.lock().unwrap_or_else(PoisonError::into_inner);
    let remaining = max_samples.saturating_sub(guard.len());
    let take = remaining.min(data.len());
    guard.extend_from_slice(&data[..take]);
}

pub fn mix_down_to_mono(interleaved: &[f32], channels: u16) -> Vec<f32> {
    let channels = channels.max(1) as usize;
    if channels == 1 {
        return interleaved.to_vec();
    }
    interleaved
        .chunks(channels)
        .map(|frame| frame.iter().sum::<f32>() / frame.len() as f32)
        .collect()
}

pub fn encode_wav_mono(samples: &[f32], sample_rate: u32) -> Result<Vec<u8>, &'static str> {
    let mut cursor = std::io::Cursor::new(Vec::new());
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut writer = hound::WavWriter::new(&mut cursor, spec).map_err(|_| "VOICE_WAV_ERROR")?;
    for sample in samples {
        let value = (sample.clamp(-1.0, 1.0) * i16::MAX as f32) as i16;
        writer.write_sample(value).map_err(|_| "VOICE_WAV_ERROR")?;
    }
    writer.finalize().map_err(|_| "VOICE_WAV_ERROR")?;
    Ok(cursor.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mixes_interleaved_frames_down_to_mono() {
        let stereo = vec![1.0, -1.0, 0.5, 0.5, 0.0, 0.0];
        assert_eq!(mix_down_to_mono(&stereo, 2), vec![0.0, 0.5, 0.0]);
        let mono = vec![0.25, -0.25];
        assert_eq!(mix_down_to_mono(&mono, 1), mono);
        assert_eq!(mix_down_to_mono(&mono, 0), mono);
    }

    #[test]
    fn computes_the_peak_of_a_buffer() {
        assert_eq!(compute_peak(&[]), 0.0);
        assert_eq!(compute_peak(&[0.0, 0.0]), 0.0);
        assert_eq!(compute_peak(&[0.1, -0.4, 0.2]), 0.4);
        assert_eq!(compute_peak(&[-1.0, 0.5]), 1.0);
    }

    #[test]
    fn resamples_linearly_between_rates() {
        let source = vec![0.0, 1.0];
        assert_eq!(resample_linear(&source, 16_000, 16_000), source);
        assert_eq!(resample_linear(&source, 2, 1), vec![0.0]);
        assert_eq!(resample_linear(&source, 1, 2), vec![0.0, 0.5, 1.0, 1.0]);
        assert_eq!(resample_linear(&[], 48_000, 16_000), Vec::<f32>::new());
        let downsampled = resample_linear(&[0.0, 0.5, 1.0, 0.5], 4, 2);
        assert_eq!(downsampled, vec![0.0, 1.0]);
    }

    #[test]
    fn encodes_a_valid_mono_wav() {
        let wav = encode_wav_mono(&[0.0, 1.0, -1.0, 0.5], 16_000).expect("wav");
        assert!(wav.starts_with(b"RIFF"));
        let mut reader = hound::WavReader::new(std::io::Cursor::new(&wav)).expect("reader");
        assert_eq!(reader.spec().channels, 1);
        assert_eq!(reader.spec().sample_rate, 16_000);
        assert_eq!(reader.spec().bits_per_sample, 16);
        let samples: Vec<i16> = reader
            .samples::<i16>()
            .map(|sample| sample.expect("sample"))
            .collect();
        assert_eq!(samples, vec![0, i16::MAX, -i16::MAX, i16::MAX / 2]);
    }

    #[test]
    fn clamps_samples_outside_full_scale() {
        let wav = encode_wav_mono(&[2.0, -2.0], 8_000).expect("wav");
        let mut reader = hound::WavReader::new(std::io::Cursor::new(&wav)).expect("reader");
        let samples: Vec<i16> = reader
            .samples::<i16>()
            .map(|sample| sample.expect("sample"))
            .collect();
        assert_eq!(samples, vec![i16::MAX, -i16::MAX]);
    }

    #[test]
    fn stop_without_capture_is_an_error() {
        let capture = VoiceCapture::default();
        assert_eq!(capture.stop(), Err("VOICE_NOT_CAPTURING"));
    }

    #[test]
    fn double_start_is_rejected() {
        let capture = VoiceCapture::default();
        capture
            .inner
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .handle = Some(CaptureHandle {
            stop: channel().0,
            done: channel().1,
            thread: None,
        });
        assert_eq!(capture.start(None), Err("VOICE_CAPTURE_BUSY"));
    }
}

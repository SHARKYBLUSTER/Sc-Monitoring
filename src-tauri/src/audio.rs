use std::io::Cursor;

use rodio::cpal::traits::{DeviceTrait, HostTrait};
use rodio::{Decoder, OutputStream, Sink, Source};
use serde::Serialize;

#[derive(Serialize)]
pub struct AudioDevices {
    pub inputs: Vec<String>,
    pub outputs: Vec<String>,
}

#[derive(Serialize)]
pub struct PlaybackResult {
    pub device: String,
    pub duration_ms: u64,
    pub mime: String,
}

pub fn list_devices() -> AudioDevices {
    let host = rodio::cpal::default_host();
    let inputs = host
        .input_devices()
        .map(|devices| devices.filter_map(|device| device.name().ok()).collect())
        .unwrap_or_default();
    let outputs = host
        .output_devices()
        .map(|devices| devices.filter_map(|device| device.name().ok()).collect())
        .unwrap_or_default();
    AudioDevices { inputs, outputs }
}

pub fn find_output_device(name: Option<&str>) -> Result<rodio::cpal::Device, &'static str> {
    let host = rodio::cpal::default_host();
    match name {
        None => host.default_output_device().ok_or("AUDIO_NO_OUTPUT_DEVICE"),
        Some(name) => host
            .output_devices()
            .map_err(|_| "AUDIO_DEVICES_ERROR")?
            .find(|device| device.name().is_ok_and(|device_name| device_name == name))
            .ok_or("AUDIO_OUTPUT_DEVICE_NOT_FOUND"),
    }
}

pub fn play_audio(
    bytes: Vec<u8>,
    device_name: Option<&str>,
    mime: &str,
    content_type: &str,
) -> Result<PlaybackResult, String> {
    let device = find_output_device(device_name).map_err(str::to_string)?;
    let device_label = device
        .name()
        .unwrap_or_else(|_| "Défaut système".to_string());
    let (_stream, handle) =
        OutputStream::try_from_device(&device).map_err(|_| "AUDIO_STREAM_ERROR".to_string())?;
    let sink = Sink::try_new(&handle).map_err(|_| "AUDIO_STREAM_ERROR".to_string())?;
    let preview = preview_bytes(&bytes);
    // Le décodeur WAV de rodio panique sur les formats que hound ne gère pas
    // (ex. WAVE_FORMAT_EXTENSIBLE) : on capture la panique pour la transformer
    // en erreur de diagnostic au lieu de faire tomber le thread.
    let decoded = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        Decoder::new(Cursor::new(bytes))
    }));
    let source = match decoded {
        Ok(Ok(source)) => source,
        Ok(Err(_)) => {
            return Err(format!(
                "AUDIO_DECODE_ERROR (content-type HTTP: {content_type}, type détecté: {mime}, début du corps: {preview})"
            ));
        }
        Err(_) => {
            return Err(format!(
                "AUDIO_DECODE_PANIC (format audio non géré par le décodeur, content-type HTTP: {content_type}, début du corps: {preview})"
            ));
        }
    };
    let duration_ms = source
        .total_duration()
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0);
    sink.append(source);
    sink.sleep_until_end();
    Ok(PlaybackResult {
        device: device_label,
        duration_ms,
        mime: mime.to_string(),
    })
}

/// Aperçu des premiers octets d'un corps de réponse : texte si majoritairement
/// imprimable (ex. JSON), sinon hexadécimal. Tronqué à 120 octets.
pub fn preview_bytes(bytes: &[u8]) -> String {
    let head = &bytes[..bytes.len().min(120)];
    if head.is_empty() {
        return "corps vide".to_string();
    }
    let printable = head
        .iter()
        .filter(|byte| byte.is_ascii_graphic() || matches!(**byte, b' ' | b'\n' | b'\r' | b'\t'))
        .count();
    if printable * 4 >= head.len() * 3 {
        format!("texte: {}", String::from_utf8_lossy(head))
    } else {
        format!(
            "hex: {}",
            head.iter()
                .map(|byte| format!("{byte:02x}"))
                .collect::<Vec<_>>()
                .join(" ")
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn previews_printable_bodies_as_text() {
        assert_eq!(
            preview_bytes(b"{\"audio\":\"...\"}"),
            "texte: {\"audio\":\"...\"}"
        );
        assert_eq!(preview_bytes(b""), "corps vide");
    }

    #[test]
    fn previews_binary_bodies_as_hex() {
        let wav = b"RIFF\x00\x00\x00\x00WAVE";
        assert!(preview_bytes(wav).starts_with("hex: 52 49 46 46"));
    }

    #[test]
    fn truncates_long_previews() {
        let long = vec![b'A'; 500];
        let preview = preview_bytes(&long);
        assert!(preview.len() < 200);
    }
}

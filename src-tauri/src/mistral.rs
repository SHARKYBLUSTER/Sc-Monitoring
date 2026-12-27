use std::time::Duration;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::{Deserialize, Serialize};

const API_BASE: &str = "https://api.mistral.ai/v1";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
const TEST_TIMEOUT: Duration = Duration::from_secs(10);
const ERROR_SNIPPET_CHARS: usize = 160;

#[derive(Clone)]
pub struct MistralClient {
    http: reqwest::Client,
}

#[derive(Deserialize)]
struct TranscriptionResponse {
    text: String,
}

pub struct SpeechResponse {
    pub bytes: Vec<u8>,
    pub content_type: String,
}

/// Listes de modèles classées par usage, issues de `GET /v1/models`.
#[derive(Serialize, Debug, PartialEq)]
pub struct MistralModels {
    pub llm: Vec<String>,
    pub stt: Vec<String>,
    pub tts: Vec<String>,
}

/// Classe les modèles de la réponse /v1/models. Parsing défensif : le champ
/// `capabilities` existe sous deux formes selon les modèles (objet de
/// booléens type `completion_chat`, ou tableau de chaînes type
/// « transcription »), donc on croise capacités et préfixes d'identifiant.
/// Les modèles archivés ou dépréciés sont exclus.
pub fn classify_models(body: &serde_json::Value) -> MistralModels {
    let empty: Vec<serde_json::Value> = Vec::new();
    let entries: &[serde_json::Value] = match body.as_array() {
        Some(array) => array,
        None => body
            .get("data")
            .and_then(|data| data.as_array())
            .unwrap_or(&empty),
    };
    let mut models = MistralModels {
        llm: Vec::new(),
        stt: Vec::new(),
        tts: Vec::new(),
    };
    for entry in entries {
        let Some(id) = entry.get("id").and_then(|value| value.as_str()) else {
            continue;
        };
        let archived = entry
            .get("archived")
            .and_then(|value| value.as_bool())
            .unwrap_or(false)
            || entry
                .get("deprecated")
                .and_then(|value| value.as_bool())
                .unwrap_or(false);
        if archived {
            continue;
        }
        let lower = id.to_lowercase();
        let capabilities = entry.get("capabilities");
        let caps_text = capabilities
            .and_then(|caps| caps.as_array())
            .map(|array| {
                array
                    .iter()
                    .filter_map(|value| value.as_str())
                    .collect::<Vec<_>>()
                    .join(" ")
                    .to_lowercase()
            })
            .unwrap_or_default();
        let caps_chat = capabilities
            .and_then(|caps| caps.get("completion_chat"))
            .and_then(|value| value.as_bool())
            .unwrap_or(false)
            || caps_text.contains("completion_chat")
            || caps_text.contains("chat");
        let is_stt = lower.contains("transcribe") || caps_text.contains("transcription");
        let is_tts = lower.contains("tts")
            || caps_text.contains("text-to-speech")
            || caps_text.contains("text_to_speech");
        let fallback_llm = [
            "mistral-",
            "ministral-",
            "magistral-",
            "codestral-",
            "devstral-",
            "open-",
            "pixtral-",
            "voxtral-",
        ]
        .iter()
        .any(|prefix| lower.starts_with(prefix))
            && !lower.contains("embed")
            && !lower.contains("moderation");
        if is_stt {
            models.stt.push(id.to_string());
        }
        if is_tts {
            models.tts.push(id.to_string());
        }
        if caps_chat || (fallback_llm && !is_stt && !is_tts) {
            models.llm.push(id.to_string());
        }
    }
    for list in [&mut models.llm, &mut models.stt, &mut models.tts] {
        list.sort();
        list.dedup();
    }
    models
}

/// Voix TTS disponible, issue de `GET /v1/audio/voices`.
#[derive(Serialize, Debug, PartialEq)]
pub struct TtsVoiceInfo {
    pub id: String,
    pub label: String,
}

/// Parse la réponse /v1/audio/voices de façon défensive (corps tableau ou
/// objet `data`, champs name/language optionnels).
pub fn classify_voices(body: &serde_json::Value) -> Vec<TtsVoiceInfo> {
    let empty: Vec<serde_json::Value> = Vec::new();
    let entries: &[serde_json::Value] = match body.as_array() {
        Some(array) => array,
        None => body
            .get("data")
            .and_then(|data| data.as_array())
            .unwrap_or(&empty),
    };
    let mut voices = Vec::new();
    for entry in entries {
        let id = entry
            .get("id")
            .and_then(|value| value.as_str())
            .or_else(|| entry.get("voice_id").and_then(|value| value.as_str()));
        let Some(id) = id else { continue };
        let name = entry.get("name").and_then(|value| value.as_str());
        let language = entry
            .get("language")
            .and_then(|value| value.as_str())
            .or_else(|| entry.get("locale").and_then(|value| value.as_str()));
        let label = match (name, language) {
            (Some(name), Some(language)) => format!("{name} — {language} ({id})"),
            (Some(name), None) => format!("{name} ({id})"),
            _ => id.to_string(),
        };
        voices.push(TtsVoiceInfo {
            id: id.to_string(),
            label,
        });
    }
    voices.sort_by(|a, b| a.id.cmp(&b.id));
    voices.dedup_by(|a, b| a.id == b.id);
    voices
}

/// L'endpoint /v1/audio/speech renvoie du JSON avec l'audio en base64 dans
/// le champ `audio_data` (content-type application/json), pas du binaire
/// direct. On extrait et décode ce champ ; un corps binaire est transmis tel quel.
fn extract_audio_bytes(bytes: Vec<u8>, content_type: &str) -> Result<Vec<u8>, String> {
    let looks_json = content_type.contains("json") || bytes.first() == Some(&b'{');
    if !looks_json {
        return Ok(bytes);
    }
    let value: serde_json::Value = serde_json::from_slice(&bytes).map_err(|_| {
        format!(
            "MISTRAL_SPEECH_ERROR_JSON_INVALID: {}",
            crate::audio::preview_bytes(&bytes)
        )
    })?;
    for field in ["audio_data", "audio"] {
        if let Some(encoded) = value.get(field).and_then(|v| v.as_str()) {
            return BASE64
                .decode(encoded)
                .map_err(|_| format!("MISTRAL_SPEECH_ERROR_BASE64_INVALID (champ {field})"));
        }
    }
    Err(format!(
        "MISTRAL_SPEECH_ERROR_NO_AUDIO_FIELD: {}",
        crate::audio::preview_bytes(&bytes)
    ))
}

/// Extrait le status HTTP et un court extrait du corps de réponse (jamais
/// journalisé, renvoyé tel quel à l'UI pour diagnostic). Les corps d'erreur
/// Mistral ne contiennent pas la clé API.
async fn http_error(response: reqwest::Response, prefix: &str) -> String {
    let status = response.status().as_u16();
    let body = response.text().await.unwrap_or_default();
    let snippet: String = body
        .chars()
        .take(ERROR_SNIPPET_CHARS)
        .collect::<String>()
        .replace(['\n', '\r'], " ");
    if snippet.trim().is_empty() {
        format!("{prefix}_HTTP_{status}")
    } else {
        format!("{prefix}_HTTP_{status}: {}", snippet.trim())
    }
}

impl MistralClient {
    pub fn new() -> Self {
        Self {
            http: reqwest::Client::new(),
        }
    }

    /// Classifie l'intention d'une transcription via `POST /v1/chat/completions`
    /// (phase 2 des commandes vocales). Le system prompt impose un JSON strict
    /// limité aux allowlists de `commands` ; la réponse est re-validée côté
    /// Rust avant toute exécution.
    pub async fn classify_intent(
        &self,
        api_key: &str,
        model: &str,
        transcript: &str,
    ) -> Result<crate::commands::Intent, String> {
        let response = self
            .http
            .post(format!("{API_BASE}/chat/completions"))
            .bearer_auth(api_key)
            .json(&serde_json::json!({
                "model": model,
                "messages": [
                    { "role": "system", "content": crate::commands::build_system_prompt() },
                    { "role": "user", "content": transcript },
                ],
                "response_format": { "type": "json_object" },
                "temperature": 0.0,
            }))
            .timeout(REQUEST_TIMEOUT)
            .send()
            .await
            .map_err(|_| "MISTRAL_NETWORK_ERROR".to_string())?;
        if !response.status().is_success() {
            return Err(http_error(response, "MISTRAL_LLM_ERROR").await);
        }
        let body: serde_json::Value = response
            .json()
            .await
            .map_err(|_| "MISTRAL_LLM_ERROR_INVALID_JSON".to_string())?;
        crate::commands::parse_chat_intent(&body)
    }

    pub async fn test_api_key(&self, api_key: &str) -> Result<(), String> {
        let response = self
            .http
            .get(format!("{API_BASE}/models"))
            .bearer_auth(api_key)
            .timeout(TEST_TIMEOUT)
            .send()
            .await
            .map_err(|_| "MISTRAL_NETWORK_ERROR".to_string())?;
        if response.status().is_success() {
            Ok(())
        } else {
            Err(http_error(response, "MISTRAL_API_KEY_REJECTED").await)
        }
    }

    /// Liste les modèles disponibles via `GET /v1/models`, classés par usage.
    pub async fn list_models(&self, api_key: &str) -> Result<MistralModels, String> {
        let response = self
            .http
            .get(format!("{API_BASE}/models"))
            .bearer_auth(api_key)
            .timeout(TEST_TIMEOUT)
            .send()
            .await
            .map_err(|_| "MISTRAL_NETWORK_ERROR".to_string())?;
        if !response.status().is_success() {
            return Err(http_error(response, "MISTRAL_MODELS_ERROR").await);
        }
        let body: serde_json::Value = response
            .json()
            .await
            .map_err(|_| "MISTRAL_MODELS_ERROR_INVALID_JSON".to_string())?;
        Ok(classify_models(&body))
    }

    /// Liste les voix TTS disponibles via `GET /v1/audio/voices`.
    pub async fn list_voices(&self, api_key: &str) -> Result<Vec<TtsVoiceInfo>, String> {
        let response = self
            .http
            .get(format!("{API_BASE}/audio/voices?limit=200"))
            .bearer_auth(api_key)
            .timeout(TEST_TIMEOUT)
            .send()
            .await
            .map_err(|_| "MISTRAL_NETWORK_ERROR".to_string())?;
        if !response.status().is_success() {
            return Err(http_error(response, "MISTRAL_VOICES_ERROR").await);
        }
        let body: serde_json::Value = response
            .json()
            .await
            .map_err(|_| "MISTRAL_VOICES_ERROR_INVALID_JSON".to_string())?;
        Ok(classify_voices(&body))
    }

    pub async fn transcribe(
        &self,
        api_key: &str,
        model: &str,
        wav: Vec<u8>,
    ) -> Result<String, String> {
        let part = reqwest::multipart::Part::bytes(wav)
            .file_name("command.wav")
            .mime_str("audio/wav")
            .map_err(|_| "MISTRAL_REQUEST_ERROR".to_string())?;
        let form = reqwest::multipart::Form::new()
            .text("model", model.to_string())
            .part("file", part);
        let response = self
            .http
            .post(format!("{API_BASE}/audio/transcriptions"))
            .bearer_auth(api_key)
            .multipart(form)
            .timeout(REQUEST_TIMEOUT)
            .send()
            .await
            .map_err(|_| "MISTRAL_NETWORK_ERROR".to_string())?;
        if !response.status().is_success() {
            return Err(http_error(response, "MISTRAL_TRANSCRIPTION_ERROR").await);
        }
        let body: TranscriptionResponse = response
            .json()
            .await
            .map_err(|_| "MISTRAL_TRANSCRIPTION_ERROR_INVALID_JSON".to_string())?;
        let text = body.text.trim();
        if text.is_empty() {
            return Err("MISTRAL_TRANSCRIPTION_EMPTY".to_string());
        }
        Ok(text.to_string())
    }

    pub async fn speak(
        &self,
        api_key: &str,
        model: &str,
        voice_id: &str,
        text: &str,
    ) -> Result<SpeechResponse, String> {
        let response = self
            .http
            .post(format!("{API_BASE}/audio/speech"))
            .bearer_auth(api_key)
            .json(&serde_json::json!({
                "model": model,
                "input": text,
                "voice_id": voice_id,
                "response_format": "wav",
            }))
            .timeout(REQUEST_TIMEOUT)
            .send()
            .await
            .map_err(|_| "MISTRAL_NETWORK_ERROR".to_string())?;
        if !response.status().is_success() {
            return Err(http_error(response, "MISTRAL_SPEECH_ERROR").await);
        }
        let content_type = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .unwrap_or("inconnu")
            .to_string();
        let bytes = response
            .bytes()
            .await
            .map(|bytes| bytes.to_vec())
            .map_err(|_| "MISTRAL_SPEECH_ERROR".to_string())?;
        let bytes = extract_audio_bytes(bytes, &content_type)?;
        Ok(SpeechResponse {
            bytes,
            content_type,
        })
    }
}

pub fn sniff_audio_mime(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(b"RIFF") {
        "audio/wav"
    } else if bytes.starts_with(b"ID3")
        || (bytes.len() > 1 && bytes[0] == 0xFF && (bytes[1] & 0xE0) == 0xE0)
    {
        "audio/mpeg"
    } else if bytes.starts_with(b"OggS") {
        "audio/ogg"
    } else if bytes.starts_with(b"fLaC") {
        "audio/flac"
    } else {
        "application/octet-stream"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sniffs_common_audio_containers() {
        assert_eq!(sniff_audio_mime(b"RIFF....WAVE"), "audio/wav");
        assert_eq!(sniff_audio_mime(b"ID3\x04\x00"), "audio/mpeg");
        assert_eq!(sniff_audio_mime(&[0xFF, 0xFB, 0x90, 0x00]), "audio/mpeg");
        assert_eq!(sniff_audio_mime(b"OggS\x00\x02"), "audio/ogg");
        assert_eq!(sniff_audio_mime(b"fLaC\x00\x00"), "audio/flac");
        assert_eq!(
            sniff_audio_mime(b"\x00\x01\x02"),
            "application/octet-stream"
        );
        assert_eq!(sniff_audio_mime(&[]), "application/octet-stream");
    }

    #[test]
    fn extracts_base64_audio_from_json_body() {
        // "UklGRg==" est le base64 de "RIFF".
        let body = br#"{"audio_data":"UklGRg=="}"#.to_vec();
        let extracted = extract_audio_bytes(body, "application/json").expect("extraction audio");
        assert_eq!(extracted, b"RIFF");
    }

    #[test]
    fn passes_binary_bodies_through_untouched() {
        let body = b"RIFF....WAVE".to_vec();
        let extracted = extract_audio_bytes(body.clone(), "audio/wav").expect("corps binaire");
        assert_eq!(extracted, body);
    }

    #[test]
    fn rejects_json_without_audio_field() {
        let body = br#"{"message":"hello"}"#.to_vec();
        let error = extract_audio_bytes(body, "application/json").expect_err("champ absent");
        assert!(error.starts_with("MISTRAL_SPEECH_ERROR_NO_AUDIO_FIELD"));
    }

    #[test]
    fn classifies_models_from_object_capabilities() {
        let body = serde_json::json!({
            "object": "list",
            "data": [
                {
                    "id": "mistral-small-latest",
                    "capabilities": { "completion_chat": true, "completion_fim": false },
                    "archived": false
                },
                {
                    "id": "mistral-embed",
                    "capabilities": { "completion_chat": false },
                    "archived": false
                },
                {
                    "id": "open-mistral-7b",
                    "capabilities": { "completion_chat": true },
                    "archived": true
                }
            ]
        });
        let models = classify_models(&body);
        assert_eq!(models.llm, vec!["mistral-small-latest"]);
        assert!(models.stt.is_empty());
        assert!(models.tts.is_empty());
    }

    #[test]
    fn classifies_models_from_array_capabilities_and_ids() {
        let body = serde_json::json!({
            "data": [
                {
                    "id": "voxtral-mini-transcribe-3-1",
                    "capabilities": ["transcription", "diarization"]
                },
                {
                    "id": "voxtral-mini-tts-3-1",
                    "capabilities": ["text-to-speech", "preset_voices"]
                },
                { "id": "ministral-8b-latest" },
                { "id": "voxtral-mini-transcribe-3", "deprecated": true }
            ]
        });
        let models = classify_models(&body);
        assert_eq!(models.stt, vec!["voxtral-mini-transcribe-3-1"]);
        assert_eq!(models.tts, vec!["voxtral-mini-tts-3-1"]);
        assert_eq!(models.llm, vec!["ministral-8b-latest"]);
    }

    #[test]
    fn classifies_empty_body_without_panicking() {
        let models = classify_models(&serde_json::json!({}));
        assert!(models.llm.is_empty() && models.stt.is_empty() && models.tts.is_empty());
        let models = classify_models(&serde_json::json!([]));
        assert!(models.llm.is_empty());
    }

    #[test]
    fn classifies_voices_from_data_array() {
        let body = serde_json::json!({
            "object": "list",
            "data": [
                { "id": "voice_592", "name": "Marie", "language": "fr" },
                { "id": "voice_478", "name": "Sheila" },
                { "voice_id": "voice_485" }
            ]
        });
        let voices = classify_voices(&body);
        assert_eq!(voices.len(), 3);
        assert_eq!(voices[0].id, "voice_478");
        assert_eq!(voices[0].label, "Sheila (voice_478)");
        assert_eq!(voices[1].id, "voice_485");
        assert_eq!(voices[1].label, "voice_485");
        assert_eq!(voices[2].id, "voice_592");
        assert_eq!(voices[2].label, "Marie — fr (voice_592)");
    }

    #[test]
    fn classifies_voices_from_bare_array_and_dedup() {
        let body = serde_json::json!([
            { "id": "voice_592" },
            { "id": "voice_592" }
        ]);
        let voices = classify_voices(&body);
        assert_eq!(voices.len(), 1);
        assert_eq!(voices[0].label, "voice_592");
        assert!(classify_voices(&serde_json::json!({})).is_empty());
    }
}

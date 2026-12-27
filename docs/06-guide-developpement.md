# SC Monitoring — Guide de développement courant

- Application : `1.0.0-beta.1`
- Contrat de snapshot : version `2`
- Plateforme cible : Windows 10/11 x64, Tauri 2, Rust, React et TypeScript
- Statut : référence pour faire évoluer le code actuel

Ce document décrit l’implémentation actuelle. Les documents `01` à `05` sont des archives historiques ; en cas de contradiction, le code, les tests de contrat et ce guide priment. La liste des commandes vocales accessibles (par catégorie, avec phrase d’exemple) est dans [`07-reference-commandes-vocales.md`](07-reference-commandes-vocales.md).

## 1. Prérequis et versions de référence

Versions utilisées pour la baseline, sans prétendre qu’elles sont les versions minimales :

- Node.js `26.15.1`, npm `11.21.3` ;
- Rust `1.100.1`, épinglé dans `rust-toolchain.toml`, cible `x86_64-pc-windows-msvc` ;
- toolchain `stable` avec `rustfmt` et `clippy` pour `verify:backend` ;
- Visual Studio Build Tools C++ et SDK Windows ;
- `protoc 36.2` ;
- Python `3.14.3` pour les scripts de release ;
- WebView2 Runtime pour exécuter l’application Tauri.

Installer les composants Rust manquants sur une nouvelle machine :

```bash
rustup component add rustfmt clippy --toolchain stable
```

Ne jamais communiquer la passphrase Star Citizen dans un chat, une commande ou un fichier de test.

## 2. Commandes

Depuis la racine du projet, dans Git Bash :

| Commande | Rôle |
| --- | --- |
| `npm ci` | Restaurer exactement les dépendances npm du lockfile |
| `npm run dev` | Serveur Vite de démonstration navigateur avec `mockApi`, pas l’application native |
| `npm run typecheck` | Vérification TypeScript sans émission |
| `npm test` | Tests Vitest sous jsdom : markup, hooks et interactions DOM |
| `npm run verify:backend` | `rustfmt --check`, Clippy strict et tests Rust |
| `npm run audit:frontend` | Audit des dépendances npm |
| `npm run verify` | Typage, tests frontend/backend, Clippy, audit npm et build frontend |
| `npm run build:app` | Build frontend puis build Rust release, sans suite de tests |
| `npm run verify:app` | `verify`, build Rust release, package local et vérification du package |
| `npm run package:local` | Alias de `verify:app` |

Ne pas laisser le serveur Vite de développement actif pendant les builds ou tests Cargo. Pour un smoke test natif sans connexion automatique :

```bash
npm run build:app
./src-tauri/target/release/sc-monitoring.exe --no-auto-connect
```

## 3. Architecture réelle

```text
Star Citizen
  │ gRPC loopback 127.0.0.1:2942, TelemetryStream uniquement
  ▼
src-tauri/src/telemetry.rs       supervisor, connexion, retry et probe du secret
src-tauri/src/state.rs           CurrentState, séquences, fraîcheur et alertes
src-tauri/src/context.rs         détection du contexte et stabilisateur 250 ms
src-tauri/src/snapshot.rs        allowlist catalogue, mapping et DTO sérialisé
src-tauri/src/mistral.rs         client API Mistral (STT, TTS, classification LLM, test de clé), HTTPS sortant uniquement
src-tauri/src/commands.rs        phase 2 vocale : allowlists fixes (vues, actions jeu), prompt LLM, parsing et validation d'intention
src-tauri/src/voice.rs           capture micro push-to-talk sur thread dédié, mixdown mono et WAV
src-tauri/src/audio.rs           périphériques audio (mic/casque), lecture TTS rodio sur sortie choisie
src-tauri/src/ptt.rs             push-to-talk global : polling clavier GetAsyncKeyState + manettes gilrs, dispatcher (capture, transcription, commandes phase 2)
  │ commande IPC get_snapshot, polling 2/5/10 Hz
  ▼
src/state/useMonitoring.ts       polling, canaux d’erreur, retries et fraîcheur
src/App.tsx                      routage, headers, bandeaux et erreurs applicatives
src/views/                      Actor, Quantum, Combat/Scanning, Status, Settings
src/services/api.ts             commandes Tauri et bascule vers mockApi hors Tauri
```

Autres responsabilités :

- `src-tauri/src/main.rs` : setup Tauri et 28 commandes IPC ;
- `src-tauri/src/settings.rs` : préférences validées et écriture atomique ;
- `src-tauri/src/credentials.rs` : Windows Credential Manager via `keyring` (passphrase telemetry et clé API Mistral) ;
- `src-tauri/src/windows.rs` : écrans, DPI, placement, plein écran et tray ;
- `src-tauri/src/logging.rs` : événements techniques sur `stderr` uniquement ;
- `src/state/navigation.ts` : destinations React, routage automatique et mode de header ;
- `src/types.ts` : contrats TypeScript du snapshot, des réglages et de `AppApi` ;
- `src/services/mockApi.ts` : données de démonstration, jamais une preuve de telemetry réelle.

Il n’y a pas d’historique persisté ni de mini-courbes actives. Seules les préférences non sensibles sont écrites sur disque.

## 4. Contrats d’exécution

### 4.1 Lecture seule et secret

- Seul endpoint telemetry : `127.0.0.1:2942`.
- Seuls appels SDK : `connect` puis `service_client(...).telemetry_stream(...)` pour la télémétrie (strictement lecture seule), et `trigger_game_action` **uniquement** dans le chemin « commandes vocales » phase 2 (connexion éphémère dédiée, allowlist fixe de `commands.rs`, réglage `voice_commands_enabled` actif, seuil de confiance appliqué — décision produit assumée sans confirmation par commande). Restent interdits partout : `ListTriggerableActions`, `stream::spawn`, toute commande frontend équivalente hors de ce chemin, et toute action sur une autre application ou l'OS.
- Ne pas modifier le checkout du SDK. Toute mise à jour de tag doit être décidée, testée et documentée séparément.
- Credential Manager : service `com.scmonitoring.local.telemetry`, compte `local-telemetry` (passphrase) ; service `com.scmonitoring.local.mistral`, compte `mistral-api-key` (clé API Mistral).
- Ne jamais journaliser la passphrase, la clé API, les frames brutes ou leur contenu.

### 4.2 États de connexion

| État | Signification actuelle |
| --- | --- |
| `OFFLINE` | Déconnexion demandée, service indisponible (`CONNECT_ERROR`) ou fin de stream (`STREAM_CLOSED`) |
| `CONNECTING` | Tentative de connexion ou stream ouvert en attente de la première frame (`STREAM_PENDING`) |
| `CONNECTED` | Au moins une frame reçue ; la fraîcheur reste un axe séparé |
| `AUTH_REQUIRED` | Secret absent, invalide ou refusé ; pas de retry avec l’ancien secret |
| `ERROR` | Autre erreur d’ouverture ou de lecture du stream |

La reconnexion est contrôlée par `Settings.reconnect` et utilise le backoff du SDK. À la fin d’un stream, le compteur n’est réinitialisé que si au moins 30 s se sont écoulées depuis sa première progression de séquence acceptée. Un stream qui produit une frame puis se ferme rapidement fait donc augmenter le backoff au lieu de repartir systématiquement à zéro. Avec `reconnect = false`, la boucle s’arrête après le premier stream terminé. `Abort` conserve un état `ERROR` avec `STREAM_ERROR`.

Le test de l’identifiant enregistré est borné par un timeout global de 10 s qui couvre `connect`, l’ouverture du stream et l’attente de la première frame. Son expiration renvoie `CREDENTIAL_TEST_TIMEOUT` et borne le temps pendant lequel le superviseur peut être occupé avant de traiter une commande `Disconnect` ou `Shutdown`.

### 4.3 Fraîcheur et erreurs frontend

- `frame_age_ms` mesure la dernière frame **reçue**, y compris une répétition.
- `last_progress_unix_ms` mesure la dernière **progression de séquence**. Une frame répétée ne modifie pas cet horodatage.
- `FRESH` : connexion établie, séquence présente et progression de moins de 5 s.
- `STALE` : au moins 5 s sans progression. Une régression de séquence réinitialise la session.
- `UNKNOWN` : connexion non établie, frame absente, séquence absente ou horodatage de progression absent. Si le header disparaît après une frame séquencée, la session n’est pas effacée : la frame est traitée normalement, `frame_sequence` et `last_progress_unix_ms` passent à `null` et la fraîcheur devient `UNKNOWN` jusqu’à la prochaine séquence. Le stabilisateur et le latch de contrat ne sont pas réinitialisés ; les données réellement absentes de la frame restent `N/D`.
- `src/state/freshness.ts` et `useMonitoring.ts` programment l’échéance sans attendre le prochain poll. Le callback recalcule la fraîcheur et réarme immédiatement le minuteur si nécessaire.
- En `STALE` ou `UNKNOWN`, les vues Actor/Quantum/Scanning/Combat, leurs jauges de header et le bandeau d’alertes du pied de page sont grisés, avec un bandeau explicite. Connexion et Réglages restent lisibles et non grisés.
- Une erreur de poll conserve le dernier snapshot et son contexte, ajoute `UI_POLL_ERROR` et marque les données `STALE` ; elle ne fabrique pas un `OFFLINE`. À l’inverse, une déconnexion ou une erreur de stream backend efface la session : cette distinction entre perte IPC et perte de liaison est intentionnelle.
- Les erreurs de réglages, de polling et d’actions ont trois états React séparés. Un poll réussi n’efface ni une erreur de chargement des réglages ni une erreur de plein écran, de connexion ou de quit.
- Les erreurs de réglages et de polling ont leurs propres boutons **Réessayer** et **Fermer** ; les erreurs d’action conservent leur bandeau fermable. Sur l’écran de chargement, **Réessayer** relance à la fois les réglages et le snapshot. `retrySnapshot` déclenche une nouvelle campagne de polling sans attendre l’intervalle courant.

### 4.4 Valeurs absentes et couleurs

- Une valeur absente ou inconnue reste `N/D`/grise ; ne jamais inventer `OFF`, `0` ou `RETRACTED`.
- Zéro reste une valeur valide lorsque le SDK le fournit réellement.
- Les seuils de boost restent : bleu `> 0.9`, jaune `0.5` à `0.9`, orange `>= 0.3` et `< 0.5`, rouge `< 0.3` ; `critical === true` force le rouge clignotant.
- Les règles de dangerosité et de couleur sont dans `src/services/danger.ts`, `vitals.ts` et `combat.ts`, avec leurs tests.

### 4.5 Commandes vocales — phase 1 (socle, sans action sur le jeu)

- Capture micro push-to-talk : `start_voice_capture` / `stop_voice_capture` sur le micro choisi (`voice_input_device`, défaut système si `null`). Le stream cpal/WASAPI vit dans un thread dédié (le type `cpal::Stream` n'est pas `Send` sous Windows) ; démarrage fail-fast via un canal de prêt, arrêt bref via `spawn_blocking`. Capture bornée à 30 s, mixdown mono, WAV 16 bits (`voice.rs`).
- `get_audio_devices` énumère micros et sorties audio (`audio.rs`, via rodio/cpal) ; `test_microphone` capture 2 s sur le micro enregistré et renvoie le niveau crête (`MicTest`).
- `stop_voice_capture` rééchantillonne le mono à 16 kHz (`resample_linear`, `STT_SAMPLE_RATE`) puis envoie le WAV à `POST /v1/audio/transcriptions` (modèle `stt_model` = `voxtral-mini-transcribe-3`, seul identifiant valide pour cet endpoint) et renvoie le texte transcrit. `speak_text` appelle `POST /v1/audio/speech` avec `response_format: "wav"`, le modèle `tts_model` (`voxtral-mini-tts-3-0`/`3-1`) et le **`voice_id` obligatoire** (`tts_voice_id`, défaut `voice_592`) ; l'endpoint renvoie du **JSON avec l'audio WAV en base64 dans le champ `audio_data`** (content-type `application/json`), que `extract_audio_bytes` décode avant lecture — puis **joue l'audio dans Rust** (rodio) sur la sortie choisie (`voice_output_device`) et renvoie `{ device, duration_ms, mime }` — plus de lecture Web Audio côté frontend. `test_mistral_api_key` fait un `GET /v1/models` (timeout 10 s, 30 s pour STT/TTS) ; avec un paramètre `api_key` fourni, elle teste cette clé **sans l'enregistrer** (test éphémère). Les erreurs API incluent le status HTTP et un extrait tronqué (160 caractères) du corps de réponse, renvoyé à l'UI pour diagnostic (jamais journalisé ; les corps d'erreur Mistral ne contiennent pas la clé).
- La clé API Mistral vit uniquement dans le Credential Manager Windows (service `com.scmonitoring.local.mistral`, compte `mistral-api-key`, valeur `Zeroizing`). Jamais dans `settings.json`, jamais journalisée, jamais dans un fixture ou un test. Seules erreurs exposées : codes non sensibles `MISTRAL_*`, `VOICE_*` et `AUDIO_*`. Les résultats de test (clé valide/invalide horodatée, niveau crête micro, périphérique de lecture TTS, transcription ou échec) s'affichent dans des **zones de statut persistantes au voisinage des boutons** — les bandeaux globaux en haut de page ne suffisaient pas en usage réel. Toute la partie vocale est regroupée dans **une seule carte** « Commandes vocales (IA Mistral) » de la vue Réglages, dans l'ordre : **clé API Mistral en premier**, puis modèles/voix, périphériques, feedback TTS et seuil, tests audio, push-to-talk souris, bindings globaux (avec bouton « Effacer les raccourcis » qui vide les deux champs, activation après sauvegarde) et le bouton « Enregistrer les réglages » en bas de carte, sous les détections ; les boutons d'action de la carte sont en `type="button"` pour ne pas soumettre le formulaire. Côté CSS, chaque groupe label+contrôle vit dans son **propre** `.settings-fields` (grille 2 colonnes) et les en-têtes de section, `credential-box`, `button-row` et notices restent **hors grille** — un premier jet avec une grille unique avait décalé les labels par rapport à leurs contrôles.
- Réglages vocaux (schéma plat) : `stt_model`, `llm_model`, `tts_model` (identifiants libres non vides, 64 caractères max — **listes dynamiques** via `get_mistral_models` qui appelle `GET /v1/models` et classe les modèles par usage avec `classify_models` : parsing défensif des deux formes de `capabilities` (objet booléen / tableau de chaînes) croisé avec les préfixes d'identifiant, exclusion des modèles `archived`/`deprecated` ; repli sur les constantes `STT_MODELS`/`LLM_MODELS`/`TTS_MODELS` de `src/types.ts` si l'API est injoignable), `tts_voice_id` (voix prédéfinie Mistral, défaut `voice_592`, 64 caractères max, non vide — **liste dynamique** via `get_mistral_voices` qui appelle `GET /v1/audio/voices?limit=200` avec parsing défensif `classify_voices` ; l'UI filtre les voix par **famille** avec `compatibleVoices`/`voiceMatchesModel` de `src/types.ts` : les modèles « tts-3 » n'acceptent que le catalogue Voxtral 3 (ids `voice_xxx`), les autres le catalogue Voxtral 2, et une voix d'une autre famille provoque l'erreur API 3051 « The requested voice is not available for this model » ; repli sur les constantes `TTS_VOICES_V3`/`TTS_VOICES_V2` via `voicesForModel` si l'API est injoignable, valeur hors liste préservée comme option « personnalisée » sans correction automatique au chargement, et remplacement automatique par la première voix compatible quand le modèle TTS change), `voice_tts_feedback` (défaut `false`), `voice_confidence_threshold` (défaut `0.7`, borné 0–1), `voice_commands_enabled` (défaut `false` — interrupteur général de la phase 2), `voice_overlay_timeout_seconds` (défaut `5`, borné 0–60, `0` = persistant — délai d'effacement automatique du retour vocal global), `voice_input_device` / `voice_output_device` (noms de périphériques, `null` = défaut système, 256 caractères max), `voice_ptt_hotkey` / `voice_ptt_joystick` (bindings PTT, voir 4.6). Un fichier legacy sans ces champs charge les défauts (`serde(default)`) et `migrate_legacy_voice_models` remplace inconditionnellement les anciens identifiants de modèles au chargement.
- **Phase 2 des commandes vocales (implémentée)** : quand `voice_commands_enabled` est actif, le dispatcher (`ptt.rs`) enchaîne après la transcription : (1) `MistralClient::classify_intent` appelle `POST /v1/chat/completions` (modèle `llm_model`, `response_format: json_object`, température 0) avec le system prompt de `commands::build_system_prompt` qui impose un JSON strict `{"action", "confidence"}` limité aux allowlists ; (2) `commands::parse_chat_intent` parse défensivement la réponse (content JSON parfois entouré de balises markdown) ; (3) `commands::resolve_command` re-valide côté Rust : action « none » → `VOICE_NO_ACTION_MATCH`, confiance sous `voice_confidence_threshold` → `VOICE_CONFIDENCE_LOW`, id hors allowlists → `VOICE_ACTION_NOT_ALLOWED` ; (4) exécution : navigation via l'événement Tauri existant `view-requested` (déjà écouté par `App.tsx`, ids de `VIEW_IDS` alignés sur `NAVIGATION` par un test de contrat) ou action jeu via `telemetry::trigger_action` — connexion éphémère `connect` + `trigger_game_action(link, action, None)` sur `127.0.0.1:2942` avec la passphrase du Credential Store, jamais sur le lien du stream telemetry ; le statut du jeu (`TriggerGameActionStatus`) est mappé en code stable (`TRIGGER_OK`, `TRIGGER_UNKNOWN_ACTION`, `TRIGGER_RATE_LIMITED`, etc.) ; (5) feedback TTS optionnel si `voice_tts_feedback` (une erreur de synthèse ne masque jamais le résultat). Le payload `voice-result` gagne un champ optionnel `command` (description de l'action ou code d'erreur) affiché sous la transcription dans la carte Réglages ; absent, le comportement phase 1 est inchangé. Côté jeu, l'option `server.game.telemetry.trigger.actions.enabled = 1` doit être activée et la passphrase telemetry enregistrée. Licence SDK : seules les actions délibérément déclenchées par le joueur sont permises — le push-to-talk est ce cas. Tests : parsing/validation en fonctions pures testées unitairement, chemin `trigger_action` testé contre `sc-telemetry-mock` (aucun test contre le jeu réel sans demande explicite). Les tests micro/TTS utilisent les périphériques **enregistrés** : après un changement de périphérique, il faut sauver les réglages avant de retester.
- Allowlist des actions jeu (fixe dans `commands::GAME_ACTIONS`) : **les 193 actions du snapshot officiel `actions.toml` du plugin `cig-oss/sc-stardeck-plugin`**, groupées par catégorie dans le prompt LLM (3-tuple id/label/catégorie française). Inclut les 4 actions destructrices marquées `hold_to_confirm` par CIG (`v_self_destruct`, `v_eject`, `v_emergency_exit`, `v_jettison_volatile_cargo`) — **décision explicite de l'utilisateur**, assumée : le chemin vocal tire au relâchement du PTT sans maintien, le seuil de confiance LLM est la seule garantie. Le jeu reste l'autorité à l'exécution et `ListTriggerableActions` est interdit dans l'application : un id refusé remonte `TRIGGER_UNKNOWN_ACTION` dans l'UI, sans effet de bord. Pour modifier la liste, se synchroniser avec le snapshot `actions.toml` du plugin StarDeck officiel ou faire confirmer un id par l'utilisateur contre son jeu. La liste complète documentée avec phrases d'exemple est dans `docs/07-reference-commandes-vocales.md`.
- **Retour vocal global (overlay)** : `src/components/VoiceOverlay.tsx`, rendu dans `App.tsx` quelle que soit la vue, affiche « Écoute en cours… » dès le début d'une commande vocale puis la transcription et l'issue (`Transcription : …` / `Commande : …`), centré à l'écran (`position: fixed`, `pointer-events: none`, `aria-live="polite"` — pas de `role="status"` pour ne pas entrer en conflit avec les notices des vues). Effacement automatique après `voice_overlay_timeout_seconds` (0 = persistant jusqu'à la commande suivante) ; une nouvelle écoute efface le résultat précédent. Le pipeline post-capture est **partagé** entre le dispatcher PTT global et les commandes IPC du bouton « Maintenir pour parler » via `ptt::process_capture` (pub) : les deux chemins émettent les mêmes événements `voice-capturing` / `voice-result` et appliquent la phase 2 — `stop_voice_capture` renvoie désormais le `VoiceResultPayload` complet au lieu du seul texte.

### 4.6 Push-to-talk global (raccourci clavier et bouton manette)

- `ptt.rs` : clavier via **polling `GetAsyncKeyState`** sur thread dédié (toutes les 10 ms, ~90 VK suivis : modificateurs, lettres, chiffres, F1-F12, touches nommées) — global, **sans focus**, sans hook ni boucle de messages (un premier jet par hook `WH_KEYBOARD_LL` a été abandonné après des échecs de détection en conditions réelles). Un thread gilrs (backend WGI `RawGameController`, qui voit les périphériques HID génériques type HOTAS/T-Rudder) surveille les boutons manette. Les deux envoient `Start`/`Stop` à un **dispatcher unique** (tâche async Tauri) qui pilote `VoiceCapture` + transcription et émet les événements Tauri « voice-capturing » (bool) et « voice-result » (`{ ok, text }`) écoutés par la vue Réglages.
- Bindings dans les réglages : `voice_ptt_hotkey` (format « Ctrl+Shift+V », modificateurs Ctrl/Alt/Shift/Win + une touche ; parseur pur `parse_hotkey` testé unitairement, validation `PTT_HOTKEY_INVALID`) et `voice_ptt_joystick` (format « Nom du périphérique|code », le code étant le code brut gilrs `Code::into_u32()` du bouton, capturé automatiquement ; validation `PTT_JOYSTICK_INVALID`). Vide = désactivé. Les listeners relisent les réglages à chaque événement : un changement prend effet après sauvegarde, sans redémarrage.
- Commandes IPC : `get_joysticks` (liste des manettes détectées), `capture_next_hotkey` et `capture_next_joystick_button` (boutons « Détecter » de l'UI, timeout 10 s, erreur `PTT_CAPTURE_TIMEOUT`), `get_ptt_status` (état des écouteurs + compteur de touches clavier détectées et dernier VK, affiché dans l'UI avec bouton « Actualiser » — la release n'a pas de console, les logs stderr y sont invisibles).

## 5. Contrats sérialisés

### 5.1 Snapshot

`MonitoringSnapshot` est en version `2`. Il contient notamment :

- versions SDK et snapshot, horodatage de création ;
- connexion, détail technique et fraîcheur ;
- séquence, âge de frame et `last_progress_unix_ms` ;
- contexte stabilisé/brut ;
- `fields: Record<string, FieldReading>` ;
- armes, contrat suivi et alertes.

Le fixture partagé est `tests/fixtures/monitoring-snapshot.json`. Le test Rust `empty_snapshot_matches_the_shared_frontend_fixture` compare la sérialisation réelle à ce fichier ; `src/services/contracts.test.ts` vérifie sa forme côté frontend. Les titres et objectifs de contrat vides sont normalisés en `null`, jamais en chaînes vides.

Toute évolution du DTO doit mettre à jour ensemble : struct Rust, `SNAPSHOT_VERSION` si changement incompatible, `src/types.ts`, `mockApi.ts`, fixtures, tests et ce guide. La version de l’application et la version du snapshot sont indépendantes.

### 5.2 Préférences

Chemin Windows : `%APPDATA%\com.scmonitoring.local\settings.json`.

Le schéma est **plat** et refuse les champs inconnus (`deny_unknown_fields`). Il n’a pas de champ `version` :

```json
{
  "polling_hz": 5,
  "auto_connect": true,
  "start_minimized": false,
  "start_fullscreen": false,
  "minimize_to_tray": true,
  "reconnect": true,
  "alert_warning_ratio": 0.25,
  "alert_critical_ratio": 0.1,
  "alert_hold_seconds": 1.0,
  "selected_monitor": null,
  "window_x": null,
  "window_y": null,
  "window_width": 1280,
  "window_height": 760,
  "stt_model": "voxtral-mini-transcribe-3",
  "llm_model": "ministral-8b-latest",
  "tts_model": "voxtral-mini-tts-3-0",
  "voice_tts_feedback": false,
  "voice_confidence_threshold": 0.7,
  "voice_commands_enabled": false,
  "voice_overlay_timeout_seconds": 5,
  "voice_input_device": null,
  "voice_output_device": null,
  "tts_voice_id": "voice_592",
  "voice_ptt_hotkey": "",
  "voice_ptt_joystick": ""
}
```

`polling_hz` accepte `2`, `5` ou `10`. Les modèles vocaux ne sont plus allowlistés statiquement : les listes affichées dans l'UI proviennent de `get_mistral_models` (API `/v1/models`), avec repli sur les constantes de `src/types.ts` ; la validation backend vérifie seulement la forme (non vide, 64 caractères max). `voice_confidence_threshold` est borné entre 0 et 1, `voice_overlay_timeout_seconds` entre 0 et 60 (`VOICE_OVERLAY_TIMEOUT_INVALID` sinon), et `voice_input_device` / `voice_output_device` sont des noms de périphériques (256 caractères max, `null` = défaut système). Au chargement, `migrate_legacy_voice_models` remplace inconditionnellement les anciens identifiants (`voxtral-small-latest`, `voxtral-mini-latest`, `voxtral-mini-tts-latest`) par les identifiants courants — un fichier d'une version précédente reste donc lisible et utilisable. L'écriture utilise un fichier temporaire puis un renommage. `update_preferences` préserve le placement plus récent. Sauvegarder le fichier avant toute migration manuelle et ne pas lui ajouter les anciens champs imbriqués des archives. La clé API Mistral n'appartient **pas** à ce fichier : elle reste dans le Credential Manager Windows.

### 5.3 IPC

Les 28 commandes actuelles sont :

```text
get_snapshot, get_settings, save_settings, get_monitors, place_window,
get_credential_state, set_passphrase, clear_passphrase, test_saved_passphrase,
connect, disconnect, toggle_fullscreen, quit_app,
get_mistral_credential_state, set_mistral_api_key, clear_mistral_api_key,
test_mistral_api_key, start_voice_capture, stop_voice_capture, speak_text,
get_audio_devices, test_microphone,
get_joysticks, capture_next_hotkey, capture_next_joystick_button, get_ptt_status,
get_mistral_models, get_mistral_voices
```

`src/services/contracts.test.ts` compare les noms dans `main.rs` et `api.ts`, ainsi que l’ordre des destinations dans `navigation.ts` et `windows.rs`.

## 6. Checklists d’extension

### Ajouter une donnée telemetry

1. Vérifier le champ et sa sémantique dans le tag SDK épinglé.
2. L’ajouter à `ALLOWED_FIELDS` dans `snapshot.rs`, et à `ALERT_FIELDS` seulement si elle doit alerter.
3. Le test `allowed_fields_exist_in_the_sdk_catalog` doit passer ; ne pas laisser un identifiant inconnu disparaître silencieusement.
4. Ajouter la donnée à `mockApi.ts` et à la vue concernée.
5. Adapter les couleurs dans le service approprié et conserver `N/D` pour l’absence.
6. Ajouter les tests Rust/frontend et documenter la donnée dans la recette manuelle.

### Ajouter une vue

1. Ajouter `ViewId` dans `src/types.ts`.
2. Ajouter la destination dans `NAVIGATION` et les règles `viewForContext` / `headerModeFor` si nécessaire.
3. Ajouter le rendu dans `App.tsx` et la vue dans `src/views/`.
4. Ajouter la même destination, au même ordre, dans `VIEW_ITEMS` de `windows.rs` pour le tray.
5. Ajouter les styles et les tests ; le test de contrat navigation doit passer.
6. Conserver l’identifiant technique `pilot` pour Scanning sauf migration explicitement décidée.

### Ajouter un contexte

1. Modifier l’enum et la détection Rust, puis `CONTEXTS`, les libellés et le routage TypeScript.
2. Couvrir les priorités et le stabilisateur de 250 ms par des tests.
3. Toute modification de priorité existante demande une preuve et une décision produit explicite.

### Ajouter une commande IPC

1. Ajouter la commande et l’enregistrer dans `generate_handler!` dans `main.rs`.
2. Ajouter la méthode dans `AppApi` (`src/types.ts`), son appel dans `api.ts` et son équivalent dans `mockApi.ts`.
3. Le test de concordance IPC doit passer.
4. Documenter la commande, ses erreurs non sensibles et son absence d’effet sur la telemetry read-only.

### Ajouter un réglage

1. Modifier `Settings`, `Default`, `validate()` et, si nécessaire, `update_preferences` dans `settings.rs`.
2. Modifier `Settings` et `DEFAULT_SETTINGS` côté frontend, puis `SettingsView.tsx`.
3. Prévoir la lecture des anciens fichiers et les tests de migration ; ne pas casser le placement conservé.
4. Mettre à jour le schéma de ce guide et les tests de validation.

## 7. Tests et définition de « terminé »

Avant de considérer un changement terminé :

- `npm run verify` réussit ;
- les tests de contrat et les fixtures sont à jour ;
- les cas absents, nuls, inconnus et limites sont couverts ;
- les interactions DOM sont testées pour tout nouveau comportement React ;
- la documentation courante et la recette manuelle sont à jour ;
- le diff est relu et ne contient ni secret, ni artefact généré, ni changement hors périmètre.

Limites des tests automatiques : ils ne remplacent ni le jeu réel, ni le Credential Manager Windows réel, ni les trois écrans/DPI, ni WebView2 prolongé, ni les mesures CPU/RAM/FPS.

## 8. Version et package local

Pour une nouvelle version applicative :

```bash
npm version <version> --no-git-tag-version
```

Aligner ensuite `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json` et `README.md`, puis exécuter `npm run verify:app`.

Le package produit :

- `src-tauri/target/release/sc-monitoring.exe` ;
- `release/sc-monitoring-mvp.zip` ;
- `release/sc-monitoring-mvp.sha256`.

Le ZIP contient aussi `AGENTS.md`, les documents `docs/` et le README du prototype afin que les liens de documentation restent locaux. `release/package_local.py` vérifie les entrées exactes, le CRC, le contenu archivé et le hash de l’EXE. Il ne publie et ne déploie rien. Tout push, tag distant ou release GitHub demande une autorisation explicite.

## 9. Travail restant explicitement ouvert

- ~~Implémenter la phase 2 des commandes vocales~~ — **fait** : voir la section Réglages vocaux ci-dessus (classification LLM, allowlists de `commands.rs`, `TriggerGameAction` sur connexion éphémère, seuil de confiance, feedback TTS, interrupteur `voice_commands_enabled`).
- Décider si l’adaptateur Protobuf exigé par l’ancienne baseline doit être implémenté : les types SDK sont encore importés directement dans `telemetry.rs`, `state.rs`, `context.rs` et `snapshot.rs`.
- Ajouter un backend `keyring` simulé pour tester `credentials.rs`, puis valider le Credential Manager réel manuellement.
- Étendre les fixtures partagées aux snapshots peuplés (`FieldReading`, armes, contrat et alertes) ; le fixture actuel verrouille le snapshot vide.
- Compléter les scénarios stream `Hang`/`Freeze` de bout en bout à 5 s ; les règles de séquence et de fraîcheur sont déjà couvertes unitairement dans `state.rs`.
- Revoir les effets de bord de `CurrentState::snapshot()` sur la temporisation des alertes, appelée par l’UI et par le tray.
- Trancher les anciens comportements non implémentés : unités configurables, suspension du polling fenêtre masquée et logs fichier avec rotation. Le code actuel utilise les unités du catalogue, poll en continu et écrit seulement sur `stderr`.
- Exécuter la recette réelle listée dans le README : contextes, reconnexion, régénération du secret, trois écrans/DPI, StarDeck, WebView2 prolongé et CPU/RAM/FPS.

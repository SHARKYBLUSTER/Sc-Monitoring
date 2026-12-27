# SC Monitoring — Guide de développement courant

- Application : `1.0.0-beta.1`
- Contrat de snapshot : version `2`
- Plateforme cible : Windows 10/11 x64, Tauri 2, Rust, React et TypeScript
- Statut : référence pour faire évoluer le code actuel

Ce document décrit l’implémentation actuelle. Les documents `01` à `05` sont des archives historiques ; en cas de contradiction, le code, les tests de contrat et ce guide priment.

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
  │ commande IPC get_snapshot, polling 2/5/10 Hz
  ▼
src/state/useMonitoring.ts       polling, canaux d’erreur, retries et fraîcheur
src/App.tsx                      routage, headers, bandeaux et erreurs applicatives
src/views/                      Actor, Quantum, Combat/Scanning, Status, Settings
src/services/api.ts             commandes Tauri et bascule vers mockApi hors Tauri
```

Autres responsabilités :

- `src-tauri/src/main.rs` : setup Tauri et 13 commandes IPC ;
- `src-tauri/src/settings.rs` : préférences validées et écriture atomique ;
- `src-tauri/src/credentials.rs` : Windows Credential Manager via `keyring` ;
- `src-tauri/src/windows.rs` : écrans, DPI, placement, plein écran et tray ;
- `src-tauri/src/logging.rs` : événements techniques sur `stderr` uniquement ;
- `src/state/navigation.ts` : destinations React, routage automatique et mode de header ;
- `src/types.ts` : contrats TypeScript du snapshot, des réglages et de `AppApi` ;
- `src/services/mockApi.ts` : données de démonstration, jamais une preuve de telemetry réelle.

Il n’y a pas d’historique persisté ni de mini-courbes actives. Seules les préférences non sensibles sont écrites sur disque.

## 4. Contrats d’exécution

### 4.1 Lecture seule et secret

- Seul endpoint : `127.0.0.1:2942`.
- Seuls appels SDK : `connect` puis `service_client(...).telemetry_stream(...)`.
- Interdits : `TriggerGameAction`, `ListTriggerableActions`, `stream::spawn` et toute commande frontend équivalente.
- Ne pas modifier le checkout du SDK. Toute mise à jour de tag doit être décidée, testée et documentée séparément.
- Credential Manager : service `com.scmonitoring.local.telemetry`, compte `local-telemetry`.
- Ne jamais journaliser la passphrase, les frames brutes ou leur contenu.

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
  "window_height": 760
}
```

`polling_hz` accepte `2`, `5` ou `10`. L’écriture utilise un fichier temporaire puis un renommage. `update_preferences` préserve le placement plus récent. Sauvegarder le fichier avant toute migration manuelle et ne pas lui ajouter les anciens champs imbriqués des archives.

### 5.3 IPC

Les 13 commandes actuelles sont :

```text
get_snapshot, get_settings, save_settings, get_monitors, place_window,
get_credential_state, set_passphrase, clear_passphrase, test_saved_passphrase,
connect, disconnect, toggle_fullscreen, quit_app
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

- Décider si l’adaptateur Protobuf exigé par l’ancienne baseline doit être implémenté : les types SDK sont encore importés directement dans `telemetry.rs`, `state.rs`, `context.rs` et `snapshot.rs`.
- Ajouter un backend `keyring` simulé pour tester `credentials.rs`, puis valider le Credential Manager réel manuellement.
- Étendre les fixtures partagées aux snapshots peuplés (`FieldReading`, armes, contrat et alertes) ; le fixture actuel verrouille le snapshot vide.
- Compléter les scénarios stream `Hang`/`Freeze` de bout en bout à 5 s ; les règles de séquence et de fraîcheur sont déjà couvertes unitairement dans `state.rs`.
- Revoir les effets de bord de `CurrentState::snapshot()` sur la temporisation des alertes, appelée par l’UI et par le tray.
- Trancher les anciens comportements non implémentés : unités configurables, suspension du polling fenêtre masquée et logs fichier avec rotation. Le code actuel utilise les unités du catalogue, poll en continu et écrit seulement sur `stderr`.
- Exécuter la recette réelle listée dans le README : contextes, reconnexion, régénération du secret, trois écrans/DPI, StarDeck, WebView2 prolongé et CPU/RAM/FPS.

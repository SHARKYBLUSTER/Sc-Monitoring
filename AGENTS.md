# Instructions pour les agents

## Référence courante

- Lire `docs/06-guide-developpement.md` avant toute modification structurelle.
- Les documents `docs/01` à `docs/05` sont des archives historiques, pas le contrat courant.
- Le projet est sous `E:\GITHUB\Sharky\SCMonitoring` ; en Git Bash : `/e/GITHUB/Sharky/SCMonitoring`.

## Contraintes non négociables

- Télémétrie en lecture seule par défaut : uniquement `connect` et `service_client(...).telemetry_stream(...)` sur `127.0.0.1:2942`, hors chemin « commandes vocales » ci-dessous.
- `TriggerGameAction` n'est autorisé que dans le chemin des commandes vocales : action issue d'une allowlist fixe côté Rust (`commands.rs`, composée exclusivement d'actions du jeu Star Citizen — actuellement les 193 actions du snapshot officiel `actions.toml` du plugin `cig-oss/sc-stardeck-plugin`), sans confirmation utilisateur obligatoire (décision produit assumée, la validation par l'allowlist et le seuil de confiance du LLM sont les seules garanties), et uniquement si le réglage `voice_commands_enabled` est activé. L'allowlist inclut les 4 actions destructrices marquées `hold_to_confirm` par CIG (`v_self_destruct`, `v_eject`, `v_emergency_exit`, `v_jettison_volatile_cargo`) : inclusion décidée explicitement par l'utilisateur en connaissance du risque (pas de maintien côté vocal) — ne pas les retirer silencieusement, toute modification de l'allowlist se décide avec lui. Les commandes vocales peuvent aussi sélectionner une vue de l'application (navigation interne à SC Monitoring via l'événement `view-requested` existant). Sont strictement interdits : toute action sur une autre application ou sur l'OS hors SC Monitoring et Star Citizen, `ListTriggerableActions`, `stream::spawn`, toute commande frontend équivalente hors de ce chemin, et la modification du checkout du SDK.
- Les écouteurs push-to-talk globaux (polling clavier `GetAsyncKeyState` et thread manette gilrs dans `ptt.rs`) ne font que déclencher le chemin vocal (capture + transcription) et ne lisent que les réglages `voice_ptt_hotkey` / `voice_ptt_joystick`. L'exécution d'une action (phase 2) n'a lieu que dans le dispatcher, après classification LLM re-validée côté Rust contre les allowlists fixes de `commands.rs` et le seuil `voice_confidence_threshold`.
- Ne jamais demander, afficher, journaliser ou committer une passphrase. Ne pas lancer de recette contre le jeu sans demande explicite de l’utilisateur.
- Une donnée absente reste `N/D`/grise : ne jamais la transformer en `OFF`, `0` ou `RETRACTED`.
- Préserver les règles de routage, les seuils de couleurs et le comportement `critical` du boost documentés dans le guide courant.
- Ne pousser, publier, déployer ou modifier un système partagé qu’après autorisation explicite de l’utilisateur.

## Vérifications

- Avant de terminer : `npm run verify`.
- Pour reconstruire et vérifier le package local : `npm run verify:app`.
- Ne pas laisser le serveur Vite de développement en cours d’exécution pendant les builds/tests Cargo.
- Ajouter ou adapter les tests pour chaque changement de comportement ou de contrat.
- Mettre à jour les fixtures, les tests de contrat et `docs/06-guide-developpement.md` lorsque le DTO, l’IPC, la navigation ou les réglages changent.

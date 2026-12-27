# Prototype M0 — télémétrie read-only

Prototype console de faisabilité, pas l’application finale. Il vérifie avec `sc-telemetry-mock` :

- deux clients `TelemetryStream` simultanés sur le même serveur loopback ;
- zéro appel à `ListTriggerableActions` et `TriggerGameAction` ;
- refus d’une mauvaise passphrase ;
- absence de frames pendant 5 s avec `AfterFrames::Hang` (condition d’entrée en `STALE`) ;
- séquence répétée avec `AfterFrames::Freeze` (le minuteur `STALE` applicatif reste à implémenter) ;
- transitions de contexte et anti-rebond de 250 ms ;
- observation continue `Pilot → Combat → Pilot` avec horodatage des changements bruts et stabilisés ;
- formatage d’une valeur avec `sc-field-catalog`.

Le helper `stream::spawn` n’est volontairement pas utilisé : il interroge `ListTriggerableActions`. Le prototype utilise `connect` puis `service_client(...).telemetry_stream(...)`, qui n’effectue aucun RPC préalable.

## Exécution

Prérequis : Rust 1.88+, `protoc` dans `PATH` et les outils MSVC C++ sous Windows.

```bash
cargo run --release
```

Par défaut, toutes les frames sont synthétiques et restent en mémoire. Le prototype n’écrit aucune télémétrie sur disque et ne contacte pas le jeu réel.

## Test réel optionnel

Après avoir activé manuellement la télémétrie dans le jeu, définissez `SC_TELEMETRY_PASSPHRASE` dans votre terminal selon votre procédure sécurisée, puis exécutez :

```bash
cargo run --release -- --live
```

L’adresse est fixée à `127.0.0.1:2942` ; le prototype n’accepte aucune adresse distante. Ne partagez jamais la passphrase dans le chat, les commandes ou les logs. Le mode live affiche uniquement la séquence et le contexte brut de dix frames, sans enregistrer leur contenu.

### Observation continue des transitions

Pour observer les changements dans un même flux, sans relancer le binaire :

```bash
cargo run --release -- --live-watch 120
```

La durée est exprimée en secondes, de 1 à 3600 ; sans valeur, elle vaut 120 secondes. Le mode `--live-watch` affiche :

- chaque changement de contexte brut avec son horodatage ;
- chaque changement de contexte stabilisé après l’anti-rebond de 250 ms ;
- un point de séquence et de contexte toutes les 5 secondes ;
- à la fin, le nombre de frames, les changements bruts et stabilisés, le contexte final et la moyenne de réception en frames/s.

Ce débit est une moyenne de réception sur la durée du watch, pas une mesure de FPS du jeu. Le mode n’enregistre toujours ni frame ni passphrase.

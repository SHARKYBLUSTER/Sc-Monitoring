# SC Monitoring — Handoff pour démarrer le MVP

> **Archive historique — ne plus utiliser pour reprendre le projet.** Le MVP a depuis évolué. Voir [06 — Guide de développement](06-guide-developpement.md) et [l’index de documentation](README.md).

- Version du document : 1.2
- Date : 2026-12-20
- Statut : **MVP local implémenté ; itération tray/plein écran/DPI testée automatiquement, validation Windows/live et performances restantes**
- Baseline associée : documents 01 à 04 en version 2.0

## 1. Décision et limites de l’autorisation

Le 2026-12-20, l’utilisateur a demandé de figer la documentation et de démarrer une première version du MVP dans une autre session, en conservant le comportement actuel **« comme cela »**.

Cette décision autorise le développement local du MVP. Elle ne signifie pas :

- que tous les contextes ou critères M0 sont validés ;
- que les performances sont acceptées ;
- qu’une distribution publique, un déploiement ou une publication est autorisée ;
- qu’il faut modifier l’algorithme de contexte, notamment pour la tourelle.

Le présent handoff prime pour organiser le démarrage. Les statuts antérieurs décrivent les preuves obtenues à chaque étape ; les points non testés restent explicites dans la section 7.

## 2. Projet et environnement

| Élément | Valeur |
|---|---|
| Projet | `E:\GITHUB\Sharky\SCMonitoring` |
| Git Bash | `/e/GITHUB/Sharky/SCMonitoring` |
| Jeu | Branche `sc-alpha-5.0.0`, build `5.0.205.33738`, change Perforce `13468618` |
| Installation du jeu | `C:\Program Files\Roberts Space Industries\StarCitizen\LIVE` |
| SDK | Tag `sc-5.0.4`, schéma `sc.game.telemetry.v1` |
| Commit SDK verrouillé | `6142464dc436238ea2b69ba714de5605272742ea` |
| Stack retenue | Tauri 2.13.1, tauri-build 2.8.1, single-instance 2.5.5, Rust, React, TypeScript, Vite |
| Plan B documenté | WPF/.NET 10 avec les `.proto` officiels ; ne pas installer et maintenir les deux stacks |
| Rust / Cargo | `1.100.1`, cible `x86_64-pc-windows-msvc` |
| Node.js / npm | Node `26.15.1`, npm `11.21.3` |
| Protobuf | `protoc 36.2` |
| MSVC | Visual Studio Build Tools `17.14.38010.16` avec outils C++ |
| WebView2 | Runtime `159.0.4402.72` déjà présent |

Écrans détectés, tous à 96 DPI :

- `DISPLAY1` : 1920 × 1080, origine `X=635, Y=-1080` ;
- `DISPLAY2` principal : 2560 × 1440, origine `X=0, Y=0` ;
- `DISPLAY5` : 1024 × 600, origine `X=2560, Y=899`.

Les coordonnées négatives, les origines non alignées et le petit écran doivent être couverts par les tests Windows.

## 3. Preuves déjà acquises

### 3.1 Compilation et mocks

Les commandes suivantes ont réussi avec le code de sortie 0 :

```bash
cargo fmt --manifest-path prototype/m0-telemetry/Cargo.toml -- --check
cargo check --manifest-path prototype/m0-telemetry/Cargo.toml
cargo run --release --manifest-path prototype/m0-telemetry/Cargo.toml
```

Les mocks couvrent :

- deux clients simultanés avec séquences `[1,2,3]` ;
- zéro appel à `ListTriggerableActions` et `TriggerGameAction` dans les compteurs ;
- mauvais secret refusé avec `UNAUTHENTICATED` ;
- `AfterFrames::Hang` : stream ouvert sans frame pendant 5 s ;
- `AfterFrames::Freeze` : séquence répétée détectée ;
- priorités de contexte et anti-rebond de 250 ms ;
- catalogue `heart_rate=60 BPM` ;
- watch mock `Pilot → Combat → Pilot` : 45 frames, trois changements bruts et trois stabilisés.

Les durées watch `0`, `abc` et `3601` sont refusées avec le code 1. Les bornes acceptées sont 1 à 3600 secondes.

**Limite :** `Hang` et `Freeze` observent les conditions brutes. La machine applicative `FRESH`/`STALE`, le non-reset du minuteur et le rendu des données obsolètes restent à implémenter.

### 3.2 Flux réel

Le tag `sc-5.0.4` a décodé le build installé dans les contextes suivants :

| Contexte | Preuve |
|---|---|
| `FrontEnd` | Dix frames, séquences 9800–9828 |
| `OnFoot` | Dix frames, séquences 58216–58265 |
| `Pilot` | Dix frames, séquences 140489–140525 |
| `Combat` | Trois passages de dix frames : 112922–112964, 144265–144302, 156669–156708 |

L’utilisateur observe la corrélation fonctionnelle : système d’armes sélectionné → `Combat`, sinon → `Pilot`. Les valeurs brutes d’`operator_mode` n’ont pas été journalisées ; la correspondance avec ce champ précis repose sur le code et cette observation.

### 3.3 Watch réel et StarDeck

Un `--live-watch 120` a produit :

- durée : 120,001 s ;
- 2334 frames, sans erreur de décodage ;
- réception moyenne : **19,45 frames/s** ;
- 19 lignes `raw` et 19 lignes `stable`, initialisation incluse ;
- **18 alternances utilisateur** après initialisation : 9 `Combat → Pilot` et 9 `Pilot → Combat` ;
- délais brut → stabilisé : **255 à 259 ms**, moyenne **256,8 ms** ;
- contexte final : `Combat` ;
- fin : `LIVE WATCH OK`.

StarDeck est resté actualisé pendant le passage `FrontEnd` et pendant ce watch, confirmation utilisateur. La coexistence est donc validée sur ces deux passages. Les actions StarDeck, la régénération de la passphrase, la reconnexion et la charge restent à tester.

La réception de 19,45 frames/s est cohérente avec le débit documenté d’environ 20 Hz. Ce n’est pas une mesure de FPS du jeu, de CPU ou de RAM.

Un heartbeat peut afficher l’ancien `context` avec un nouveau `raw` pendant la fenêtre de 250 ms. C’est le comportement attendu du stabilisateur, pas une incohérence.

## 4. Décisions figées pour la première version

1. **Read-only strict :** utiliser `connect` puis `service_client(...).telemetry_stream(...)`. Ne jamais appeler `TriggerGameAction` ou `ListTriggerableActions`.
2. **Helper exclu :** ne pas utiliser `stream::spawn`, qui appelle `ListTriggerableActions` dans le tag analysé.
3. **Local uniquement :** adresse fixe `127.0.0.1:2942` dans le prototype ; aucune adresse distante dans le MVP.
4. **Temps réel sans historique :** pas de frames, événements ou contrats écrit sur disque ; pas de statistiques de session.
5. **Tampons volatils :** mini-courbes bornées à 30 secondes ou 180 points par série, première limite atteinte, effacées à la déconnexion.
6. **Frontend :** dernier snapshot compact interrogé à 5 Hz par défaut, maximum 10 Hz ; pas de frame Protobuf brute dans l’UI.
7. **Contexte actuel conservé :** ordre et priorités de `prototype/m0-telemetry/src/context.rs`, anti-rebond de 250 ms.
8. **Tourelle :** le retour `Combat` observé est accepté pour cette première version. Les champs de la tourelle ne sont pas validés. Ne pas changer la priorité sans nouvelle preuve et décision explicite.
9. **StarDeck :** ses actions peuvent rester activées pour StarDeck uniquement. SC Monitoring ne découvre et ne déclenche aucune action.
10. **Secret :** Windows Credential Manager via `keyring` pour l’application. La variable d’environnement du prototype est uniquement temporaire pour les recettes manuelles.
11. **Ressources originales :** aucun asset CIG ou StarDeck copié ; application non officielle et indépendante.
12. **Pas de widgets inventés :** munitions et températures détaillées d’armes restent exclues sans preuve dans le schéma ou le flux.

### Rappel de l’algorithme de contexte actuel

1. `FRONT_END` / `LOADING` selon `game.state`.
2. Si le jeu n’est pas `IN_GAME` ou si l’acteur est absent → `UNKNOWN`.
3. `ON_FOOT` → `OnFoot`, `EVA` → `Eva`.
4. Si `SEATED`, dans l’ordre :
   - `operator_mode = TURRET` → `Turret` ;
   - `operator_mode = COMBAT` ou `MISSILE` → `Combat` ;
   - `crew_role = GUNNER` avec frame `turret` → `Turret` ;
   - `crew_role = GUNNER` sans frame `turret` → `Gunner` ;
   - `crew_role = PILOT` → `Pilot` ;
   - `crew_role = CREW` → `Crew` ;
   - sinon → `Unknown`.
5. Tout candidat doit rester stable 250 ms avant la bascule.

## 5. Code et documents réutilisables

```text
prototype/m0-telemetry/
├─ Cargo.toml             dépendances SDK épinglées sur sc-5.0.4
├─ Cargo.lock             commit SDK vérifié
├─ rust-toolchain.toml    Rust 1.100.1 / MSVC
├─ LICENSE-SDK.txt
├─ NOTICE-SDK.txt
├─ README.md              mocks, --live et --live-watch
└─ src/
   ├─ main.rs             client direct, mocks, live et watch
   └─ context.rs          détection et Stabilizer 250 ms
```

Documents à lire dans cet ordre :

1. [05-handoff-mvp.md](05-handoff-mvp.md) ;
2. [03-specifications-techniques.md](03-specifications-techniques.md) ;
3. [04-rapport-prototype.md](04-rapport-prototype.md) ;
4. [02-etude-faisabilite.md](02-etude-faisabilite.md) ;
5. [01-cadrage-produit.md](01-cadrage-produit.md) ;
6. `prototype/m0-telemetry/README.md`, `src/main.rs` et `src/context.rs`.

## 6. Jalonnement du MVP

| Jalon | Travail attendu | Critère de sortie |
|---|---|---|
| **M1 — Socle télémétrie** | Adaptateur read-only, états de connexion, reconnection, fraîcheur, Credential Manager, snapshot compact | Tests mock et revue du chemin direct ; aucune action ni persistance |
| **M2 — Contexte** | Réutiliser la machine à états, le cache courant et le stabilisateur | Tests unitaires et watch mock ; mapping actuel inchangé |
| **M3 — Vues** | React/TypeScript, vues fixes, jauges SVG, alertes, polling 5 Hz | Recette mock puis manuelle ; rendre les transitions et mesurer leur latence |
| **M4 — Windows** | Écrans, DPI PerMonitorV2, tray, instance unique, réglages | Tests sur les trois écrans, coordonnées négatives et 1024 × 600 |
| **M5 — Durcissement** | Logs nettoyés, sécurité, performances, licences, package personnel | Critères mesurés et acceptés avant toute diffusion |

**Point de départ recommandé :** M1 puis M2 avant de construire toutes les vues. Ne pas déclarer les jalons M3 à M5 terminés sans preuves d’exécution.

## 7. Backlog explicite — validation réelle restante

- `Loading` n’a pas été capturé en réel.
- La tourelle retourne `Combat` selon l’observation utilisateur ; ses champs spécifiques ne sont pas validés. Comportement accepté pour la V1, pas validation technique des readings de tourelle.
- `Gunner`, `Crew`, `Eva` et le quantique sont implémentés dans les vues, mais ne sont pas validés en réel.
- Le rendu WebView2 et le critère « visible en moins d’1 s après stabilisation » ne sont pas testés dans l’application lancée.
- `FRESH`/`STALE`, le seuil de 5 s et le non-reset sur séquence répétée sont implémentés et testés unitairement ; les scénarios `Hang` et `Freeze` restent à vérifier dans le jeu.
- `EndStream`, `Abort`, reconnexion et `AUTH_REQUIRED` sont implémentés ; la mauvaise passphrase est couverte par mock. La régénération réelle de la passphrase et les reconnexions après incident restent à tester.
- Le Credential Manager Windows est implémenté avec `keyring`, mais son écriture, lecture et suppression réelles n’ont pas été exercées pendant le développement automatisé.
- L’interface Tauri, le snapshot IPC, le tray et l’instance unique compilent ; les trois écrans, les coordonnées négatives, le DPI et le cycle de vie natif restent à exercer manuellement.
- CPU, RAM, latence de rendu et FPS du jeu ne sont pas mesurés.
- La coexistence avec StarDeck est acquise pour le prototype M0, pas pour l’application MVP. Les actions StarDeck et la charge restent à tester. Le test de passphrase du MVP est sérialisé pour ne pas créer deux streams simultanés.
- L’inspection disque après une session réelle reste à faire.
- Le contact support/confidentialité reste à définir avant toute installation ou diffusion plus large.

## 8. Validation manuelle du MVP

1. Recompiler et tester localement avec les commandes du `README.md` racine.
2. Lancer l’executable uniquement dans une session utilisateur explicite, avec le jeu et la telemetry activés.
3. Enregistrer la passphrase dans le Credential Manager via l’écran Réglages, puis tester connexion, déconnexion et suppression.
4. Suivre la recette `FrontEnd`, `OnFoot`, `Pilot`, `Combat`, les trois écrans et StarDeck décrite dans le `README.md`.
5. Relever séparément les contextes non capturés, les erreurs de reconnexion, le rendu, la charge et toute donnée inattendue.
6. Inspecter le dossier de préférences après la session : il ne doit contenir que les réglages, jamais une frame, un contrat, une stat de session ou une passphrase.

### Critère de la première itération

Le socle compile et ses tests passent ; le chemin direct n’appelle aucun RPC d’action ; le snapshot ne contient ni secret ni frame brute ; `STALE` et les transitions sont testés sur mock ; aucune télémétrie n’est écrite sur disque. Ce critère est atteint pour le code et les mocks, pas pour la recette live.

## 9. Sécurité et conduite des tests

- Ne jamais demander ni recevoir la passphrase dans le chat, les commandes ou les logs.
- Ne pas exécuter `--live` ou `--live-watch` contre le jeu de sa propre initiative.
- Pour une recette manuelle, l’utilisateur définit localement `SC_TELEMETRY_PASSPHRASE` avec `read -s`, puis l’efface avec `unset`.
- Ne journaliser que des états, séquences et contextes techniques non sensibles ; jamais le contenu des frames.
- Ne pas modifier `user.cfg`, la mémoire du jeu ou les actions StarDeck.
- Ne pas publier, packager pour diffusion ou modifier des systèmes partagés. Seul un package local personnel est autorisé ; il ne doit être ni déployé ni partagé.

## 10. Références principales

- [Cadrage produit 2.0](01-cadrage-produit.md)
- [Étude de faisabilité 2.0](02-etude-faisabilite.md)
- [Spécifications techniques 2.0](03-specifications-techniques.md)
- [Rapport M0 2.0](04-rapport-prototype.md)
- [README du prototype](../prototype/m0-telemetry/README.md)

## 11. Preuves d’implémentation locale

Les commandes suivantes ont été exécutées sur le poste, avec les résultats indiqués :

| Commande | Résultat |
|---|---|
| `cargo +stable fmt --manifest-path src-tauri/Cargo.toml -- --check` | Succès avec le `rustfmt` stable déjà installé ; aucun composant ajouté |
| `cargo check --manifest-path src-tauri/Cargo.toml` | Succès sans avertissement après corrections |
| `npm run test:backend` | **21 tests Rust réussis**, y compris mocks read-only, mauvaise passphrase, supervisor, fraîcheur et remplacement des réglages |
| `npm test` | **21 tests frontend réussis** |
| `npm run build` | Build TypeScript/Vite de production réussi |
| `npm run build:app` | Build release Windows réussi sur les sources finales |
| `python release/package_local.py` | Archive locale et SHA-256 créés |
| Vérification `ZipFile.testzip` et hashes | Aucune erreur, quatre entrées attendues, hash identique disque/ZIP/fichier SHA-256 |

Preuves complémentaires :

- la recherche statique ne trouve aucun `TriggerGameAction`, `ListTriggerableActions` ou `stream::spawn` dans `src-tauri/src` ;
- les compteurs des mocks confirment zéro RPC d’action ;
- le seul endpoint applicatif trouvé est `127.0.0.1:2942` ;
- `Cargo.lock` fixe les crates SDK sur le commit `6142464dc436238ea2b69ba714de5605272742ea` ;
- une revue indépendante a vérifié les contrats read-only, DTO, fraîcheur et courbes ; ses constats bloquants ont été corrigés et la contre-revue ne signale aucun bloqueur ;
- le manifeste canonique `dpiAware=true` et `dpiAwareness=PerMonitorV2` permet au binaire de test Windows de démarrer, contrairement à la première forme invalide.

`single-instance 2.5.5` exige Tauri `^2.12` : la combinaison initialement envisagée avec Tauri 2.10.2 est donc impossible. Les versions compatibles retenues et épinglées sont Tauri 2.13.1 et tauri-build 2.8.1.

L’application MVP n’a pas été lancée contre le jeu pendant ces vérifications. Un smoke test avec `--no-auto-connect` a confirmé une fenêtre native « SC Monitoring » réactive et aucune connexion TCP associée au PID ; le processus a ensuite été arrêté et aucun dossier de configuration n’a été créé. Cela ne valide pas le contenu visuel WebView2. Le Credential Manager réel, les trois écrans et la recette live restent des validations manuelles distinctes.

## 12. Itération tray, plein écran et résolution — 2026-12-20

### Changements

- La barre latérale React est supprimée. Le sous-menu **Vues** du tray expose le suivi automatique, Connexion, Acteur, Pilotage, Combat/Gunner, Tourelle, Équipage et Réglages. Les identifiants sont allowlistés dans Rust et TypeScript ; l’événement `view-requested` ne transporte aucune telemetry.
- Le tray conserve **Afficher**, **Réduire**, **Quitter** et ajoute **Basculer le plein écran**. Sortir du plein écran ne réaffiche pas une fenêtre qui était masquée dans le tray.
- La préférence `start_fullscreen`, fausse par défaut, active le plein écran Windows natif au prochain démarrage. Elle est incompatible avec `start_minimized`. Les anciens fichiers JSON sans ce champ restent lisibles.
- Les placements sont calculés en pixels physiques dans la `work_area` du moniteur. La taille est bornée à cette zone, les origines négatives et non alignées sont supportées. Un changement de DPI contraint la géométrie actuelle sans restaurer l’ancien écran ni annuler le redimensionnement logique de Windows. Le minimum 800 × 500 est appliqué nativement en pixels physiques, sans `minWidth`/`minHeight` logiques dans la configuration Tauri.
- Les états plein écran, maximisé et réduit ne remplacent pas la dernière géométrie fenêtrée. L’enregistrement des préférences préserve également le placement plus récent au lieu d’écraser celui-ci avec un formulaire ancien. Une lecture `current_monitor` indisponible n’efface plus la sélection d’écran existante.
- `MonitorInfo` expose la résolution et la zone utile. L’ancienne commande IPC `save_window_placement`, inutilisée et ambiguë entre pixels CSS et physiques, est supprimée.
- La coquille CSS utilise une colonne flex : les bandeaux optionnels ne déplacent plus le workspace dans une ligne de grille vide.

### Preuves de cette itération

| Commande | Résultat |
|---|---|
| `cargo check --manifest-path src-tauri/Cargo.toml` | Succès sans avertissement |
| `cargo test --manifest-path src-tauri/Cargo.toml` | **30 tests Rust réussis** |
| `npm test` | **24 tests frontend réussis** |
| `npm run build` | Typage TypeScript et build Vite réussis |
| `npm run build:app` | Build release Windows final réussi, code 0 |
| `python release/package_local.py` + verification `ZipFile` | Quatre entrées, CRC valide, contenus disque/ZIP et SHA-256 concordants |
| Smoke test final `--no-auto-connect` | PID 21288, fenêtre « SC Monitoring » réactive, `NO_TCP_CONNECTIONS`, processus de test arrêté |

Empreinte de l’exécutable livrée : `d2a67e63e447cf04ce45fb41c8d354d44e326a1796af89c50b4f2dd415ec4c96`. Archive : 4 057 380 octets. Tous les fichiers sources et `dist` vérifiés sont antérieurs à l’exécutable. La tentative de lecture PowerShell de la géométrie a échoué sur un paramètre `[ref]` ; ses coordonnées nulles ne sont pas retenues comme preuve.

La revue indépendante `windows-ui-review`, puis sa contre-revue ciblée après corrections, ne signale aucun bloqueur sur le DPI courant, le plein écran masqué, le minimum physique, la sélection d’écran, le tray ou les contraintes read-only.

Les nouveaux tests couvrent l’allowlist des vues, les réglages hérités, les modes de démarrage contradictoires, la préservation du placement et de la sélection d’écran, le centrage avec `Y` négatif, le bornage aux bords et à une zone utile 1024 × 560.

### Limites de cette itération

Ces preuves ne valident pas encore le menu natif visible, le contenu WebView2, les transitions plein écran réelles, les trois écrans physiques ou les changements DPI réels. Ces points restent dans la recette manuelle. Aucun test live n’a été lancé pendant cette itération.

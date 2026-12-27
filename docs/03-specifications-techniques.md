# SC Monitoring — Spécifications techniques du MVP

> **Archive historique.** Cette baseline ne décrit plus tout le code actuel. Pour les contrats courants, voir [06 — Guide de développement](06-guide-developpement.md) et [l’index de documentation](README.md).

- Version du document : 2.0
- Date : 2026-12-20
- Statut : **baseline technique figée pour le MVP ; implémentation locale autorisée dans une nouvelle session**
- Références : [Cadrage produit](01-cadrage-produit.md), [Étude de faisabilité](02-etude-faisabilite.md), [Rapport M0](04-rapport-prototype.md)
- Handoff d’implémentation : [05-handoff-mvp.md](05-handoff-mvp.md)

## 1. Objectif du système

Développer une application Windows personnelle qui présente la télémétrie courante de Star Citizen sur un écran choisi, avec des vues qui changent automatiquement selon le contexte du joueur.

Le MVP est strictement :

- **temps réel** : pas d’historique consultable, pas de statistiques de session ;
- **lecture seule** : seul `TelemetryStream` est appelé ;
- **local** : connexion à `127.0.0.1:2942` par défaut, aucun serveur applicatif distant ;
- **automatique** : vues fixes fournies par l’application, pas d’éditeur de disposition ;
- **non intrusif** : zone de notification, instance unique et charge mesurée pendant le jeu.

## 2. Contraintes non négociables

1. Ne jamais appeler `TriggerGameAction` ou `ListTriggerableActions`, ni exposer une commande frontend permettant de les appeler.
2. Ne jamais écrire une frame, un événement ou un contrat de télémétrie sur disque.
3. Ne jamais journaliser la passphrase, les frames brutes ou leur contenu.
4. Ne pas exposer `grpc.client.server.external` ; l’application utilise uniquement le loopback.
5. Ne pas présenter une donnée comme actuelle lorsque sa fraîcheur est inconnue ou obsolète.
6. Épingler tous les crates SDK sur le même tag, initialement `sc-5.0.4`.
7. Isoler les types Protobuf dans un adaptateur afin de limiter l’impact d’un changement de schéma.
8. Conserver uniquement les préférences non sensibles dans un fichier de configuration.
9. Utiliser des icônes et ressources originales ; ne pas copier les assets CIG ou StarDeck.

## 3. Architecture générale

```text
Star Citizen
    │ gRPC loopback, TelemetryStream, environ 20 Hz
    ▼
Backend Rust
    ├─ Adaptateur SDK / Protobuf
    ├─ Gestion de la connexion et de la fraîcheur
    ├─ Cache courant des données rares
    ├─ Machine à états de contexte
    └─ Dernier MonitoringSnapshot compact
            │ interrogation à 5 Hz, maximum 10 Hz
            ▼
Frontend React / TypeScript
    ├─ Vues automatiques par contexte
    ├─ Jauges SVG et alertes
    ├─ Tampons volatils pour mini-courbes
    └─ Écrans de réglages

Intégration Windows transverse : écrans, positionnement, DPI, zone de notification, instance unique.
```

### Principes d’architecture

- Le backend reçoit toutes les frames mais ne conserve que **l’état courant nécessaire**.
- Le frontend ne reçoit jamais une frame Protobuf brute complète.
- Les événements Tauri sont réservés aux changements de connexion, de contexte et aux commandes Windows ; ils ne portent pas chaque frame.
- Le frontend obtient le dernier snapshot par la commande `get_latest_snapshot`, selon le modèle du viewer officiel.
- Les modules SDK, contexte, snapshot et intégration Windows sont indépendants et testables séparément.
- Le flux read-only est ouvert directement avec `service_client(...).telemetry_stream(...)`. Tout helper qui interrogerait les actions, notamment `stream::spawn`, est proscrit dans ce chemin.

## 4. Stack technique

| Couche | Choix | Règle de version |
|---|---|---|
| Backend | Rust stable | Minimum 1.88 ; version exacte dans `rust-toolchain.toml` |
| Application desktop | Tauri 2 | Version compatible validée au prototype, verrouillée par `Cargo.lock` |
| Télémétrie | `sc-telemetry-client` (`connect`, `service_client`, auth et backoff), `sc-telemetry-proto`, `sc-field-catalog` ; `stream::spawn` exclu | Dépendances Git sur le tag `sc-5.0.4`, même tag pour toutes |
| Tests SDK | `sc-telemetry-mock` | Même tag que les autres crates SDK |
| Async / sérialisation | Tokio, Serde, `serde_json` | Versions verrouillées par `Cargo.lock` |
| Secret Windows | `keyring` avec Windows Credential Manager | Version 4.x et backend validés au M0 ; aucune alternative de stockage en clair |
| Frontend | React + TypeScript | Versions verrouillées par le lockfile npm |
| Build frontend | Vite | Node.js 22+ |
| Style | Tailwind CSS | Thème sombre et styles adaptatifs compilés localement |
| Jauges | Composants SVG/React originaux | Pas de dépendance à des assets CIG |
| Mini-courbes | `uPlot` si nécessaire | Seulement pour les courbes ; pas de bibliothèque de graphiques supplémentaire |
| Instance unique | Plugin Tauri Single Instance | Enregistré avant les autres plugins |
| Empaquetage | Paquet Tauri Windows | Package personnel testé sur le PC cible |

Aucune branche `main` flottante ne sera utilisée pour les crates SDK.

### 4.1 Politique de compatibilité jeu ↔ SDK

| Couple initial | Statut au 2026-12-20 | Preuve encore requise |
|---|---|---|
| Jeu `5.0.205.33738`, branche `sc-alpha-5.0.0`, change `13468618` ↔ SDK `sc-5.0.4`, schéma `sc.game.telemetry.v1` | **Partiellement validé** : quatre contextes réels et 18 transitions backend validés le 2026-12-20 ; watch de 2334 frames à 19,45 frames/s | Capturer `Loading`, recetter les autres contextes et sous-frames, mesurer le rendu UI ; reconnexion |

À chaque patch du jeu ou du SDK :

1. Relever `Branch`, `Version` et `RequestedP4ChangeNum` dans `build_manifest.id`, sans copier de données de profil.
2. Identifier le tag SDK candidat et épingler toutes les crates sur ce même tag.
3. Exécuter les tests de contrat avec `sc-telemetry-mock`.
4. Exécuter un test réel en lecture seule et relever uniquement les états techniques nécessaires à la recette, sans enregistrer les frames.
5. Mettre à jour la table de compatibilité, le `sdk_tag` affiché dans le diagnostic et les présentes spécifications.
6. Si aucun tag compatible n’est disponible, afficher une incompatibilité explicite et ne pas basculer sur `main`.

L’issue SDK #5 documentant des contradictions du site développeur, les `.proto` et la documentation du tag épinglé sont les références d’implémentation ; le flux réel reste la validation finale.

### 4.2 Coexistence avec StarDeck

La [documentation RSI Telemetry API](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/telemetry/) indique explicitement que plusieurs applications peuvent être connectées simultanément au service local. La **coexistence est validée sur deux passages le 2026-12-20** : StarDeck s’actualisait pendant la lecture de dix frames réelles `FrontEnd` et pendant le watch de 120,001 s comportant 18 transitions `Pilot ↔ Combat`. Les actions, la régénération de la passphrase, la reconnexion et la charge restent à valider sur le build et avec le plugin installés.

- StarDeck et SC Monitoring établissent chacun une connexion cliente sortante vers le même serveur `127.0.0.1:2942`. SC Monitoring ne doit ouvrir aucun écouteur sur ce port.
- Chaque client reçoit son propre flux selon `server.game.telemetry.stream.interval.ms`. La charge supplémentaire du second client devra être mesurée avec les deux applications actives.
- Les deux applications utilisent la même passphrase. Sa régénération ferme les streams ouverts : SC Monitoring devra passer à `AUTH_REQUIRED` sans tempête de retries et demander la nouvelle valeur. L’utilisateur devra aussi la resaisir dans StarDeck, les deux stockages étant séparés ; SC Monitoring ne lira pas le profil du jeu pour automatiser cette synchronisation.
- `Game Telemetry Actions` peut rester activé pour StarDeck. Cela ne change pas le caractère read-only de SC Monitoring, dont l’adaptateur n’expose aucune méthode d’action.
- Les actions manuelles initiées dans StarDeck seront simplement reflétées par les frames suivantes dans SC Monitoring.

### 4.3 Arbitrage pour une technologie moins intrusive

**Décision du 2026-12-20 : Tauri/Rust est retenu pour M0 et les spécifications v1.1 sont validées. Les variantes WPF ne seront pas installées.**

| Option | Installation de développement | Empreinte et intégration | Appréciation |
|---|---|---|---|
| Tauri 2 + Rust + TypeScript, architecture détaillée dans ce document | Rust, Node.js, `protoc`, Build Tools C++ ; WebView2 déjà présent | Réutilisation maximale des crates officiels ; empreinte WebView2 à mesurer | Meilleur choix si la réutilisation du SDK officiel prime |
| **WPF C#/.NET 10 + `.proto` officiels + `Grpc.Tools`** | SDK .NET 10 LTS seul ; `Grpc.Tools` embarque la génération Protobuf ; pas de Rust, Node.js, `protoc` séparé ou Build Tools C++ | Interface native, tray, multi-écran, DPI et Credential Manager ; client gRPC, reconnexion et catalogue à implémenter | **Alternative privilégiée si une installation allégée et une empreinte native priment** |
| WPF + bibliothèque tierce `ROBdk97.ScLocalTelemetry` v1.0.1 | SDK .NET 10 et paquet NuGet ; mock et catalogue documentés | Réduit le travail, mais dépendance jeune : 16 commits sur environ un mois et un seul auteur analysé ; schéma extrait de l’exécutable du build local, sans garantie de support | Piste à auditer, **non recommandée par défaut** avant revue licence/supply-chain et tests |

Pour la bibliothèque tierce, la licence MIT couvre son code, pas nécessairement les descripteurs CIG extraits. Les fonctions optionnelles d’actions, de lecture du profil ou de l’exécutable devraient être exclues. Les `.proto` officiels restent le choix le plus prudent.

L’arbitrage Tauri/Rust est enregistré ci-dessus pour M0. Si WPF est réactivé ultérieurement, les sections stack, structure, IPC, sécurité, tests et jalons devront être adaptées ; il ne faudra pas installer ni maintenir les deux stacks.

## 5. Prérequis d’exécution et de développement

### Exécution sur le PC cible

- Windows 10 ou 11 ;
- Microsoft Edge WebView2 Runtime uniquement si la variante Tauri est retenue ;
- Star Citizen Alpha 5.0.0 compatible avec le tag SDK retenu ;
- télémétrie activée manuellement dans les options du jeu ;
- passphrase copiée depuis **Options > Comms, FOIP, VR & Head Tracking** ;
- `Game Telemetry Actions` désactivée pour un usage seul, mais pouvant rester activée pour StarDeck en coexistence, sans modifier le read-only de SC Monitoring ;
- `Game Telemetry Debug Info` désactivée pour le MVP, sauf besoin de diagnostic explicite.

### Développement

Une seule stack sera installée, selon l’arbitrage de la section 4.3 :

- **Variante Tauri :** Rust 1.88+ et Cargo, Node.js 22+ et npm, `protoc` dans `PATH`, Visual Studio Build Tools C++ et SDK Windows ;
- **Variante WPF :** SDK .NET 10 LTS, avec `Grpc.Tools` restauré par NuGet pour générer les clients depuis les `.proto` officiels ;
- Git dans les deux cas.

L’application ne modifiera pas automatiquement `user.cfg` et ne tentera pas d’activer elle-même la télémétrie.

## 6. Structure logique du projet

```text
SCMonitoring/
├─ docs/
├─ src/
│  ├─ components/
│  │  ├─ gauges/
│  │  ├─ alerts/
│  │  └─ layout/
│  ├─ views/
│  │  ├─ ActorView.tsx
│  │  ├─ PilotView.tsx
│  │  ├─ CombatView.tsx
│  │  ├─ TurretView.tsx
│  │  ├─ CrewView.tsx
│  │  └─ StatusView.tsx
│  ├─ panels/
│  │  ├─ ExplorationPanel.tsx
│  │  ├─ QuantumPanel.tsx
│  │  ├─ VehicleStatusPanel.tsx
│  │  └─ WeaponsPanel.tsx
│  ├─ services/
│  │  ├─ snapshotPolling.ts
│  │  └─ settingsApi.ts
│  ├─ state/
│  ├─ types/
│  ├─ App.tsx
│  └─ main.tsx
├─ src-tauri/
│  ├─ src/
│  │  ├─ main.rs
│  │  ├─ telemetry/
│  │  │  ├─ sdk_adapter.rs
│  │  │  ├─ connection.rs
│  │  │  └─ current_state.rs
│  │  ├─ context/
│  │  │  └─ state_machine.rs
│  │  ├─ snapshot/
│  │  │  ├─ dto.rs
│  │  │  └─ mapper.rs
│  │  ├─ windows/
│  │  │  ├─ monitors.rs
│  │  │  └─ notification.rs
│  │  ├─ settings.rs
│  │  └─ credentials.rs
│  ├─ Cargo.toml
│  └─ tauri.conf.json
├─ package.json
└─ vite.config.ts
```

Cette structure est une cible logique ; les fichiers pourront être regroupés sans changer les responsabilités.

## 7. Gestion de la connexion et de la fraîcheur

### 7.1 États de connexion

| État | Condition | Comportement |
|---|---|---|
| `OFFLINE` | Jeu ou service inaccessible | Afficher l’état hors ligne et programmer une reconnexion |
| `CONNECTING` | Connexion initiale ou nouvelle tentative | Ne pas afficher d’anciennes valeurs comme actuelles |
| `CONNECTED` | Flux authentifié et frames reçues | Afficher le snapshot courant |
| `AUTH_REQUIRED` | `UNAUTHENTICATED` | Arrêter les tentatives avec l’ancienne passphrase et demander une nouvelle saisie |
| `ERROR` | Autre erreur gRPC ou interne | Afficher un code d’erreur non sensible et journaliser uniquement le diagnostic technique |

`RESOURCE_EXHAUSTED` après des échecs d’authentification est traité avec temporisation. `UNAVAILABLE` lorsque le jeu n’a pas encore généré de passphrase dans ses options est traité comme service non prêt.

### 7.2 Fraîcheur

La fraîcheur est un indicateur séparé de la connexion :

- `FRESH` : une frame avec une nouvelle séquence a été reçue il y a moins de 5 secondes ;
- `STALE` : aucune nouvelle séquence depuis au moins 5 secondes ;
- les valeurs peuvent rester visibles grisées en `STALE`, accompagnées d’un bandeau explicite ;
- à la déconnexion, les données courantes et les tampons graphiques sont effacés ;
- une séquence répétée ne réinitialise pas le minuteur de fraîcheur ;
- une séquence qui recule après un redémarrage du jeu est traitée comme une nouvelle session.

Pour correspondre au cadrage UC-05, l’interface présente `OFFLINE` comme « Hors ligne », `CONNECTING` comme « Connexion », `CONNECTED + FRESH` comme « Connecté », et tout état accompagné de `STALE` comme « Données obsolètes ». `AUTH_REQUIRED` et `ERROR` affichent en plus leur motif non sensible.

Le frontend recalcule l’âge au rendu à partir de `frame_age_ms` et `snapshot_created_unix_ms`, puis programme un minuteur à l’échéance exacte des 5 secondes. Le passage visuel à `STALE` ne dépend donc pas de la périodicité d’interrogation, y compris à 2 Hz.

La reconnexion est déléguée au client SDK lorsque possible. Toute temporisation complémentaire utilise une attente exponentielle avec variation aléatoire, sans nouvelle tentative automatique après rejet de la passphrase.

## 8. Machine à états de contexte

### 8.1 Contextes du MVP

| Contexte | Vue associée |
|---|---|
| `FRONT_END` | Écran d’attente/menu |
| `LOADING` | Écran de chargement |
| `ON_FOOT` | Personnage à pied |
| `EVA` | Personnage en apesanteur/EVA |
| `PILOT` | Pilotage et instruments |
| `COMBAT` | Armes et état du véhicule |
| `TURRET` | Tourelle et armes |
| `GUNNER` | Poste de tir sans frame tourelle spécifique |
| `CREW` | Poste d’équipage |
| `UNKNOWN` | Vue générique et diagnostic non sensible |

Le contexte de connexion reste indépendant : un contexte `PILOT` peut être accompagné d’un indicateur `STALE`.

### 8.2 Algorithme ordonné et transitions

Le contexte est recalculé avec la chaîne `if/else` suivante, dans cet ordre exact :

1. Si `game.state = FRONT_END`, retenir `FRONT_END` ; si `LOADING`, retenir `LOADING`.
2. Si le jeu n’est pas `IN_GAME` ou si l’acteur est absent, retenir `UNKNOWN`.
3. Si `locomotion = ON_FOOT`, retenir `ON_FOOT` ; si `EVA`, retenir `EVA`.
4. Si `locomotion = SEATED`, évaluer les cas suivants dans l’ordre et s’arrêter au premier qui correspond :
   - `operator_mode = TURRET` → `TURRET` ;
   - `operator_mode = COMBAT` ou `MISSILE` → `COMBAT`, quel que soit le rôle ;
   - `crew_role = GUNNER` et frame `turret` présente → `TURRET` ;
   - `crew_role = GUNNER` → `GUNNER` ;
   - `crew_role = PILOT` → `PILOT` ;
   - `crew_role = CREW` → `CREW` ;
   - tout autre cas, y compris `UNSPECIFIED` → `UNKNOWN`.
5. Toute autre valeur de locomotion ou valeur inconnue donne `UNKNOWN`.

Ainsi, `PILOT + COMBAT` donne `COMBAT`, et `GUNNER + COMBAT` sans tourelle donne également `COMBAT`. Un `crew_role` indéterminé ne bascule jamais implicitement vers `CREW`.

**Confirmation fonctionnelle du 2026-12-20 :** aux commandes du vaisseau, l’utilisateur observe `Combat` lorsque le système d’armes est sélectionné et `Pilot` sinon. Un passage réel de dix frames `Pilot` et trois passages de dix frames `Combat` confirment les contextes et cette corrélation. Les valeurs brutes d’`operator_mode` n’ont pas été journalisées. Un watch réel de 120,001 s a ensuite validé 18 alternances dans un même flux, avec des délais brut → stabilisé de 255–259 ms et une moyenne de 256,8 ms. La transition backend et l’anti-rebond sont validés ; le rendu visible dans l’UI et sa latence restent à mesurer. **Pour la baseline MVP, l’utilisateur demande de conserver l’algorithme actuel**, y compris le retour `Combat` observé en tourelle. Ce contexte n’est pas validé au niveau des champs et toute modification de priorité nécessitera une nouvelle preuve et une décision explicite.

Règles transverses :

- Les frames `vehicle`, `weapons` et `turret` complètent la vue selon les règles ci-dessus ; elles ne définissent pas seules le contexte.
- `menu_open` ajoute un badge « Menu » sans provoquer de changement de vue.
- Les événements `ACTOR_ENTER_SEAT` et `ACTOR_LEAVE_SEAT` accélèrent l’évaluation, mais l’état acteur confirme la transition.
- Tout contexte candidat, y compris `UNKNOWN`, doit rester stable pendant **250 ms** avant la bascule. Pendant ce délai, le dernier contexte stable est conservé.
- La bascule doit être visible en moins d’**1 seconde** après stabilisation du nouvel état.

**Armes à pied :** aucun contexte dédié n’est créé sur la seule présence de `weapons`. Un panneau d’armes dans `ActorView` ne sera activé que si le M0 identifie sur flux réel un critère fiable d’arme active. À défaut, les armes à pied seront marquées « non validées » et ne seront pas promises dans le MVP ; les vues `COMBAT`, `GUNNER` et `TURRET` restent couvertes par l’algorithme ci-dessus.

### 8.3 Correspondance contexte → composant

| Contexte | Composant principal | Panneaux conditionnels |
|---|---|---|
| `FRONT_END`, `LOADING`, `UNKNOWN` | `StatusView` | Diagnostic local |
| `ON_FOOT`, `EVA` | `ActorView` | `ExplorationPanel`, `WeaponsPanel` si validé au M0 |
| `PILOT` | `PilotView` | `ExplorationPanel`, `QuantumPanel`, `VehicleStatusPanel` |
| `COMBAT`, `GUNNER` | `CombatView` | `VehicleStatusPanel` |
| `TURRET` | `TurretView` | `CombatView` pour les armes et `VehicleStatusPanel` si les données sont présentes |
| `CREW` | `CrewView` | `ExplorationPanel`, `QuantumPanel`, `VehicleStatusPanel` |

### 8.4 Sous-état quantique

Lorsque `vehicle.state.quantum_travel.state` vaut `ALIGNING`, `TRAVELING` ou `COOLDOWN`, un panneau quantique remplace les instruments secondaires dans la vue de siège courante. Il affiche, selon présence :

- état du drive ;
- progression du spooling et de la calibration ;
- destination ;
- ETA ;
- distance restante ;
- carburant quantique.

Ce panneau ne constitue pas un historique et disparaît lorsque le jeu quitte ces états.

## 9. Correspondance données → vues

| Vue | Sources Protobuf | Widgets initiaux |
|---|---|---|
| Commun | `header`, `game.state`, `game.menu_open` | Connexion, fraîcheur, contexte, badge menu |
| Personnage | `actor.vitals`, `actor.environment`, `actor.state` | Santé, oxygène, faim, hydratation, température, cœur, gravité, pression, atmosphère respirable |
| Exploration | `actor.state.location`, `crime_stat`, `tracked_contract` | Hiérarchie de position, juridiction, armistice, CrimeStat, objectif et progression du contrat |
| Armes à pied | `weapons`, si le critère d’arme active est validé au M0 | Panneau conditionnel dans `ActorView`, sinon non validé |
| Pilotage | `vehicle.state.flight.instruments` | Vitesse, altitude, altitude radar, vario, cap, carburants, jauge G, boost |
| `VehicleStatusPanel` | `vehicle.state` | Nom/type, boucliers et faces, santé/coque, mode principal, train/VTOL, annunciateurs |
| Quantique | `vehicle.state.quantum_travel` | État, spooling, calibration, destination, ETA, distance |
| Combat | `weapons`, `vehicle.state.annunciators` | Preset, état de chaque arme, contre-mesures, alertes impact/missile |
| Tourelle | `turret`, `weapons`, frames acteur/véhicule présentes | Amplification de lumière, armes et états communs disponibles |
| Équipage | `actor.state.seat_name`, `operator_mode`, données véhicule | Siège, mode opérateur et widgets communs pertinents |

Règles de correspondance :

- Les valeurs optionnelles absentes affichent `N/D`, jamais zéro par défaut.
- Les ratios sont formatés avec `sc-field-catalog` lorsque un champ correspondant existe.
- Les unités et libellés ne sont pas codés en dur dans les vues lorsque le catalogue fournit déjà la définition.
- `ActorContract.details` est mis en cache en RAM par `revision` ; seul le dernier détail courant est conservé.
- Les munitions et températures d’armes ne sont pas incluses tant que le flux réel ne démontre pas leur disponibilité.

## 10. Snapshot échangé avec le frontend

Le snapshot est versionné et compact. Structure logique :

```text
MonitoringSnapshot
├─ snapshot_version: number
├─ sdk_schema: string
├─ sdk_tag: string
├─ snapshot_created_unix_ms: number
├─ connection: ConnectionStatus
├─ frame_sequence: uint64 | null
├─ frame_age_ms: number | null
├─ context:
│  ├─ kind: ContextKind
│  ├─ locomotion: string | null
│  ├─ crew_role: string | null
│  ├─ operator_mode: string | null
│  ├─ seat_name: string | null
│  ├─ vehicle_name: string | null
│  └─ vehicle_type: string | null
├─ actor: ActorSnapshot | null
├─ vehicle: VehicleSnapshot | null
├─ weapons: WeaponsSnapshot | null
├─ turret: TurretSnapshot | null
└─ alerts: AlertSnapshot[]
```

Interdictions pour le DTO :

- pas de passphrase ;
- pas de frame Protobuf brute ;
- pas de tableau d’événements historique ;
- pas de coordonnées ou données inutiles à la vue courante ;
- pas de message d’erreur contenant des données personnelles ou la passphrase.

Les interfaces TypeScript correspondantes seront couvertes par des tests de contrat de sérialisation.

## 11. Temporisation et mémoire temps réel

- Réception SDK : environ 20 Hz par défaut selon la documentation du tag ; le watch réel du 2026-12-20 a mesuré 19,45 frames/s de moyenne sur 120,001 s (2334 frames), sans constituer une mesure de FPS du jeu.
- Backend : conservation du dernier état dans un mécanisme `watch` ou un verrou async approprié.
- Frontend : interrogation à **5 Hz par défaut**, réglable à 2, 5 ou 10 Hz.
- Fenêtre réduite : interrogation graphique suspendue ; la connexion backend reste gérée.
- Mini-courbes : tampon circulaire volatile borné à **30 secondes ou 180 points par série, selon la première limite atteinte**. À 10 Hz, la limite de 180 points est donc atteinte après 18 secondes.
- Le tampon est effacé à la déconnexion, à la fermeture et lorsque la série n’est plus pertinente.
- Aucune écriture disque dans le chemin de traitement des frames.

Ce tampon sert uniquement à dessiner une tendance immédiate ; il ne constitue pas un historique consultable et n’est jamais restauré au redémarrage.

## 12. Interface utilisateur

### 12.1 Principes

- Thème sombre de type cockpit, lisible à distance.
- Vues automatiques fixes ; aucun glisser-déposer dans le MVP.
- Widgets essentiels visibles sans défilement sur un écran 1024 × 600.
- Disposition compacte sous environ 1200 × 700, disposition étendue au-dessus.
- Valeur absente : `N/D` ; valeur obsolète : grisée avec bandeau.
- Les alertes associent toujours couleur, texte et/ou icône ; la couleur n’est jamais le seul indicateur.

### 12.2 Alertes

- Niveaux internes : `NOMINAL`, `WARNING`, `CRITICAL`.
- Seuils en pourcentage par défaut : avertissement 25 %, critique 10 %, modifiables dans les réglages.
- Alertes visuelles intégrées aux widgets ; pas de fenêtre modale et pas de son dans le MVP.
- Hystérésis ou temporisation pour éviter les clignotements autour d’un seuil.
- Les annunciateurs `MAJOR_*` et alertes missile/impact sont prioritaires.

### 12.3 Unités

- Métrique par défaut.
- Vitesse : m/s ou km/h.
- Altitude/distance : m ou km selon la grandeur, avec option pieds pour l’altitude.
- Température : °C par défaut, °F en option.
- Les conversions sont centralisées dans un module testé, pas dispersées dans les composants.

## 13. Intégration Windows

### 13.1 Écrans multiples

- Énumération via les APIs Tauri Window/Monitor.
- Vérification au M0 que le manifeste Windows utilise bien la gestion DPI par écran **PerMonitorV2** ; activation explicite si Tauri ne la fournit pas par défaut.
- L’utilisateur peut choisir « écran actuel » ou un écran explicite dans les réglages.
- Les coordonnées natives physiques sont utilisées pour le placement ; les conversions logiques/physiques tiennent compte du `scale_factor` de chaque écran.
- La fenêtre est bornée dans la `work_area` de l’écran cible.
- Les coordonnées négatives et les origines non alignées sont supportées.
- La configuration conserve l’identifiant de l’écran et ses dernières limites comme indice de secours.
- Si l’écran choisi n’existe plus, l’application utilise l’écran courant ou principal et informe l’utilisateur.
- Les changements de résolution ou de DPI sont revérifiés à l’ouverture des réglages et à la restauration de la fenêtre.

Configuration cible à tester : 2560 × 1440 principal, 1920 × 1080 avec `Y` négatif, et 1024 × 600 déporté.

### 13.2 Zone de notification

- Icône permanente tant que l’application tourne.
- États visuels : hors ligne, connecté, alerte.
- Clic principal : afficher/masquer la fenêtre principale.
- Menu : `Ouvrir`, `Réglages`, `Quitter`.
- Fermer la fenêtre la réduit dans la zone de notification ; seul `Quitter` termine le processus.
- Infobulle limitée à l’état de connexion, sans données de télémétrie.

### 13.3 Instance unique

Une seule instance peut consommer le flux et afficher l’icône. Une seconde tentative de lancement donne le focus à la fenêtre de l’instance existante.

## 14. Réglages et stockage

### 14.1 Fichiers

- Préférences : `%APPDATA%\SCMonitoring\settings.json`.
- Logs techniques : `%LOCALAPPDATA%\SCMonitoring\logs`, avec rotation simple.
- Passphrase : Windows Credential Manager, cible `SCMonitoring/telemetry`, jamais dans `settings.json`.

### 14.2 Schéma logique des préférences

```json
{
  "version": 1,
  "monitor": {
    "mode": "current",
    "id": null,
    "last_bounds": null
  },
  "window": {
    "width": 1024,
    "height": 600
  },
  "refresh_hz": 5,
  "units": {
    "speed": "m/s",
    "altitude": "m",
    "temperature": "C"
  },
  "alerts": {
    "warning_ratio": 0.25,
    "critical_ratio": 0.10,
    "enabled": true
  }
}
```

L’ensemble des préférences est validé avant écriture. Une écriture temporaire suivie d’un remplacement atomique évite un fichier tronqué. Aucune frame n’est ajoutée à ce fichier.

## 15. Contrat IPC Tauri

| Commande | Usage | Fréquence |
|---|---|---|
| `get_latest_snapshot` | Lire le dernier état compact | 2–10 Hz |
| `list_monitors` | Peupler le choix de l’écran | À la demande |
| `get_settings` | Lire les préférences | Au démarrage et à la demande |
| `save_settings` | Valider et sauver les préférences | À la demande |
| `move_window_to_monitor` | Appliquer le choix d’écran | À la demande |
| `set_telemetry_passphrase` | Transmettre le secret au backend | À la demande |
| `clear_telemetry_passphrase` | Supprimer le secret | À la demande |
| `test_telemetry_connection` | Tester la connexion en lecture seule | À la demande |
| `show_main_window` | Restaurer la fenêtre | À la demande |
| `show_settings_window` | Ouvrir les réglages | À la demande |

Aucune commande `trigger_game_action`, `list_triggerable_actions` ou équivalente ne sera exposée.

La surface IPC sera restreinte par les permissions Tauri, une CSP restrictive et l’absence de contenu distant.

## 16. Sécurité et confidentialité

- Loopback uniquement ; refus de toute adresse non locale dans le MVP. La documentation du SDK indique que le transport n’est pas chiffré : cette limitation est acceptable uniquement parce que le flux reste local et n’est jamais exposé au réseau.
- Un adaptateur applicatif `ReadOnlyTelemetryClient` expose uniquement l’abonnement au flux. Il utilise `connect` puis `service_client(...).telemetry_stream(...)` ; le helper `stream::spawn` est exclu car il appelle `ListTriggerableActions`. L’adaptateur ne possède aucune méthode de déclenchement ou de découverte d’actions et ne transmet aucun client d’action au reste de l’application. Les définitions générées présentes dans les dépendances ne sont pas une surface utilisable par le frontend.
- Aucune commande IPC d’action ; tests statiques ciblant le code applicatif et sa surface IPC, sans prétendre analyser ou modifier les dépendances SDK.
- Passphrase transmise uniquement au backend et stockée dans le Credential Manager.
- Copies temporaires du secret effacées avec `zeroize` lorsque possible.
- Cycle de vie à tester au M0 : conservation après redémarrage du jeu et régénération manuelle. Après `UNAUTHENTICATED`, les retries avec l’ancien secret s’arrêtent et une nouvelle saisie est demandée.
- Logs limités aux états, codes d’erreur et événements techniques ; rotation et absence de contenu.
- Aucun nom de joueur, contrat, position ou contenu de frame dans les logs.
- Dépendances verrouillées et analysées avant packaging.
- Pas d’évaluation de code distant, pas de contenu frontend distant.
- L’application ne demande pas de privilèges administrateur pour fonctionner.

## 17. Journalisation et diagnostic

Niveaux :

- `INFO` : démarrage, arrêt, connexion établie/perdue, changement de contexte ;
- `WARN` : frame obsolète, reconnexion, écran cible disparu ;
- `ERROR` : erreur gRPC ou interne avec code et pile technique nettoyée.

Un écran de diagnostic local peut afficher le tag SDK, le schéma, l’état de connexion, la séquence courante, l’âge de frame et le contexte. Il ne doit pas afficher la passphrase ni exporter les frames.

## 18. Stratégie de tests

### 18.1 Tests unitaires Rust

- Toutes les combinaisons `locomotion` × `crew_role` × `operator_mode` pertinentes.
- Priorité tourelle/combat, états `UNSPECIFIED`, acteur absent et contexte instable.
- Anti-rebond de 250 ms et bascule maximale d’1 seconde.
- `menu_open` sans changement de contexte.
- Séquence répétée, séquence réinitialisée et seuil de 5 secondes.
- Cache du contrat par révision et absence des valeurs optionnelles.
- Conversion d’unités et correspondance des seuils.

### 18.2 Tests d’intégration avec `sc-telemetry-mock`

- Connexion et décodage de frames synthétiques.
- Mauvaise passphrase et `UNAUTHENTICATED`.
- Service indisponible puis rétablissement.
- `AfterFrames::Hang` : stream gRPC ouvert sans nouvelle frame, détection `STALE` à 5 s.
- `AfterFrames::Freeze` : dernière frame répétée avec la même séquence, sans réinitialisation du minuteur de fraîcheur.
- `EndStream` et `Abort` : passage à `OFFLINE` ou `ERROR` selon le cas.
- Absence de tout appel aux RPC d’action dans le code applicatif.

### 18.3 Tests frontend

- Rendu des états nominal/warning/critical et `N/D`.
- Formatage des unités et valeurs optionnelles.
- Bascule des vues sur réception d’un nouveau contexte.
- Tampon circulaire borné et effacement à la déconnexion.
- Disposition compacte 1024 × 600 sans masquage des widgets essentiels.

### 18.4 Tests Windows manuels

- Déplacement et redémarrage sur chacun des trois écrans.
- Coordonnées négatives et écran 1024 × 600.
- DPI réel 96, puis passage temporaire et autorisé d’un écran à 125 % ou 150 % pour rendre le test PerMonitorV2 effectif, avec restauration ensuite.
- Vérification de la gestion PerMonitorV2 dans le manifeste et du placement après changement d’échelle.
- Débranchement simulé de l’écran cible.
- Réduction/restauration via la zone de notification et fermeture versus quitter.
- Seconde instance redirigée vers la première.
- Veille/reprise et fermeture brutale du jeu.

### 18.5 Tests de sécurité

- Revue et recherche statique dans le code applicatif confirmant que `ReadOnlyTelemetryClient` n’expose aucun appel à `TriggerGameAction` ou `ListTriggerableActions` et qu’aucune commande IPC d’action n’existe.
- Inspection de `settings.json` et des logs après une session : aucun secret ni contenu.
- Vérification que seule une adresse loopback est acceptée.
- Vérification des permissions IPC et de la CSP.

### 18.6 Tests de coexistence avec StarDeck

- Démarrer le jeu avec StarDeck seul, puis avec SC Monitoring seul, puis avec les deux : vérifier que les deux flux restent `FRESH` et que les vues des deux applications se mettent à jour.
- Vérifier qu’aucun écouteur de SC Monitoring n’occupe le port `2942` et que les deux clients utilisent bien des connexions sortantes vers le jeu.
- Avec `Game Telemetry Actions` activé pour StarDeck, déclencher manuellement une action depuis StarDeck et vérifier son reflet dans SC Monitoring, sans aucun appel d’action depuis SC Monitoring.
- Régénérer la passphrase avec les deux clients connectés : vérifier la fermeture des streams, l’état `AUTH_REQUIRED` et l’absence de retries en boucle. Resaisir ensuite la nouvelle valeur dans SC Monitoring et dans StarDeck, sans lecture automatique du profil par SC Monitoring.
- Fermer et redémarrer le jeu, puis vérifier la reconnexion des deux applications.
- Mesurer CPU, RAM et FPS avec StarDeck seul comme référence, puis avec StarDeck et SC Monitoring simultanément.

## 19. Recette avec le jeu réel

Scénario minimal à exécuter avec l’utilisateur :

**État au 2026-12-20 :** les étapes 1 et 2 ont été réalisées avec le prototype console. Les contextes `FrontEnd`, `OnFoot`, `Pilot` et `Combat` ont été décodés avec `sc-5.0.4`. StarDeck s’actualisait pendant `FrontEnd` et pendant le watch de 120,001 s. `Loading` n’a pas été capturé : l’étape 3 reste partielle. Le watch a validé 18 transitions backend de l’étape 4 avec des délais de 255–259 ms ; son rendu visible dans l’UI reste à mesurer. Les étapes 5 à 12 et la coexistence StarDeck approfondie restent dans le backlog du MVP autorisé et détaillé dans [05-handoff-mvp.md](05-handoff-mvp.md).

1. Démarrer Star Citizen et activer manuellement la télémétrie en lecture seule.
2. Copier la passphrase et la saisir dans SC Monitoring.
3. Charger l’univers et vérifier la vue menu/chargement puis la vue à pied.
4. Entrer dans un vaisseau et occuper le siège pilote ; vérifier la bascule automatique.
5. Tester les modes vol, combat et quantique disponibles.
6. Tester un poste d’équipage, une tourelle et EVA si les conditions de test le permettent.
7. Observer les frames `weapons` à pied pour déterminer si un critère fiable d’arme active existe ; ne pas activer le panneau sans cette preuve.
8. Consigner les valeurs `locomotion`, `crew_role`, `operator_mode` et les sous-frames présentes pour chaque transition, sans enregistrer les frames.
9. Ouvrir/fermer le menu et vérifier l’absence de clignotement de contexte.
10. Fermer le jeu et vérifier le passage à `OFFLINE`. Le scénario `STALE` est validé séparément sur mock, sans suspendre le processus du jeu.
11. Redémarrer le jeu et vérifier la reconnexion, la validité de la passphrase et l’absence d’anciennes données présentées comme actuelles.
12. Déplacer l’application sur chacun des trois écrans, effectuer le test DPI autorisé puis redémarrer l’application.

Les contextes non accessibles pendant la recette seront marqués « non validés en réel », jamais déclarés compatibles par déduction.

## 20. Critères de performance et d’acceptation

### 20.1 Instrumentation des mesures

- **Latence :** le backend horodate `snapshot_created_unix_ms`. Après chaque mise à jour, le frontend attend le prochain `requestAnimationFrame` puis calcule l’écart avec `performance.timeOrigin + performance.now()`. Seuls les agrégats de latence sont conservés pour le diagnostic, pas les valeurs de télémétrie.
- **CPU :** moyenne relevée pendant 30 minutes dans le Gestionnaire des tâches Windows, dont la base est la capacité totale du système et non un seul cœur.
- **RAM :** somme des ensembles de travail privés (« working sets ») de tous les processus de l’application, y compris WebView2, relevée pendant les mêmes 30 minutes.
- **Contexte :** horodatage technique de la stabilité du nouvel état et du rendu de la nouvelle vue.
- **FPS :** PresentMon, avec sa version consignée dans le rapport de test.

### 20.2 Critères

| Critère | Cible MVP |
|---|---|
| Fraîcheur | `STALE` visuel déclaré à l’échéance de 5 s sans nouvelle séquence, indépendamment du rafraîchissement UI |
| Bascule de contexte | Visible en moins d’1 s après 250 ms de stabilité |
| Latence backend → rendu | p95 ≤ 250 ms à 5 Hz sur une mesure continue de 5 minutes |
| CPU application | Cible initiale < 3 % en moyenne sur 30 min, base « capacité totale Windows » |
| Mémoire application | Cible initiale < 300 Mo en moyenne sur 30 min, tous processus inclus |
| Persistance | Zéro frame/événement/contrat écrit sur disque |
| Actions | Zéro appel à `TriggerGameAction` ou `ListTriggerableActions` dans le code applicatif et à l’exécution |
| Écrans | Position restaurée et utilisable sur les trois écrans détectés, test DPI effectif inclus |
| Compatibilité SDK | Flux réel validé avec le tag documenté ; aucun tag flottant |

### 20.3 Protocole FPS comparatif

1. Utiliser le même build du jeu, les mêmes paramètres graphiques, le même vaisseau et un parcours aussi reproductible que possible.
2. Réaliser quatre passages alternés de 5 minutes : A avec StarDeck seul, B avec StarDeck et SC Monitoring, A avec StarDeck seul, B avec les deux applications. Laisser 2 minutes de stabilisation avant chaque mesure.
3. Conserver SC Monitoring sur l’écran cible pendant les passages B et utiliser le même outil PresentMon pour tous les passages. Un passage supplémentaire sans StarDeck pourra servir de diagnostic, sans modifier la comparaison principale.
4. Calculer la médiane des FPS de chaque passage après stabilisation, puis comparer la médiane des deux passages B à celle des deux passages A.
5. La cible initiale est un écart **≤ 5 %** entre StarDeck seul et StarDeck + SC Monitoring. Si elle n’est pas atteinte, le jalon de performance n’est pas validé en l’état et doit être optimisé ou explicitement renégocié.

Les cibles CPU/RAM/FPS sont des budgets de prototype, pas des résultats déjà obtenus.

## 21. Découpage de réalisation après validation

| Jalon | Contenu | Critère de sortie |
|---|---|---|
| M0 — Prototype | Arbitrage de stack, acceptation des termes, prérequis, mock, connexion réelle, contextes, coexistence StarDeck, passphrase et écrans | Preuves et réserves documentées dans `04-rapport-prototype.md` ; décision de démarrage dans `05-handoff-mvp.md` |
| M1 — Socle télémétrie | Adaptateur SDK, connexion, fraîcheur, snapshot | Tests mock et flux réel lecture seule |
| M2 — Contexte | Machine à états et cache courant | Tests unitaires des transitions |
| M3 — Vues | Personnage, pilotage, combat, tourelle, équipage et alertes | Recette visuelle sur données mock puis réelles |
| M4 — Windows | Écrans, DPI, zone de notification, instance unique, réglages et secret | Tests manuels Windows passés |
| M5 — Durcissement | Performance, sécurité, logs, package personnel | Tous les critères d’acceptation mesurés |

**Décision du 2026-12-20 :** l’utilisateur autorise le démarrage de M1 dans une nouvelle session avec le comportement actuel figé. M2 à M5 seront enchaînés selon le [handoff MVP](05-handoff-mvp.md) et les validations obtenues. Les points M0 non testés restent des critères de recette explicites ; ils ne sont pas réputés validés par cette autorisation.

## 22. Hors périmètre explicite

- Historique, enregistrement, statistiques et export de session ;
- actions de jeu et automatisation ;
- éditeur libre de tableaux de bord ;
- cloud, comptes, télémétrie distante et multi-joueurs ;
- développement d’un plugin Stream Deck ; la coexistence avec StarDeck est en revanche incluse dans les tests ;
- lecture mémoire ou modification du jeu ;
- distribution publique ;
- widgets non présents dans le schéma validé.

## 23. Conformité de licence et livraison

- Projet gratuit et non commercial : aucune vente, publicité, sponsoring, paywall ou fonctionnalité payante.
- Avant toute intégration au M0, confirmation que l’intégrateur est majeur et accepte les *Star Citizen Developer Terms and Licence*.
- Chaque copie contiendra la licence, les notices requises et l’identification des modifications. Les ajouts originaux pourront rester privés.
- Avant installation, le README expliquera la fonction, les limites, les finalités, les destinataires, la rétention, la suppression des données et fournira un contact support et confidentialité.
- Nom, icônes, thème et autres ressources seront originaux. Aucun asset CIG ou StarDeck ne sera extrait ou réutilisé.
- L’écran « À propos » indiquera que SC Monitoring est une application non officielle et indépendante, non approuvée et non supportée par RSI/CIG. Cette mention sera également obligatoire sur toute version publique.
- Les données resteront sur l’appareil du joueur ; aucune mutualisation, aucun profilage et aucune revente de télémétrie.

## 24. Décisions et baseline MVP

1. **Confirmé avec la v1.1 :** fermer réduit dans la zone de notification.
2. **Confirmé avec la v1.1 :** tampon volatile borné à 30 secondes ou 180 points, selon la première limite atteinte.
3. **Confirmé avec la v1.1 :** seuils d’alerte initiaux de 25 % et 10 %.
4. **Confirmé :** le panneau d’armes à pied reste conditionné à une preuve au M0.
5. **Confirmé avec la v1.1 :** budgets CPU/RAM et protocole comparatif FPS avec StarDeck.
6. **Ouvert :** quel contact support et confidentialité inscrire dans le README avant installation de l’application ?
7. **Confirmé le 2026-12-20 :** l’intégrateur est majeur et accepte les *Star Citizen Developer Terms and Licence* avant le M0.
8. **Partiellement confirmé le 2026-12-20 :** `sc-5.0.4` a décodé les contextes réels `FrontEnd`, `OnFoot`, `Pilot` et `Combat` et validé 18 transitions backend ; sa compatibilité complète sera confirmée ou le tag remplacé après la recette des autres contextes et du rendu UI.
9. **Confirmé le 2026-12-20 :** Tauri/Rust est retenu pour M0 ; les variantes WPF et la bibliothèque tierce ne sont pas sélectionnées.
10. **Coexistence confirmée sur deux passages le 2026-12-20, validation complète ouverte :** StarDeck s’actualisait pendant `FrontEnd` et pendant le watch de 18 transitions ; actions, régénération, reconnexion et charge restent à tester dans le MVP.
11. **Autorisé le 2026-12-20 :** installation des seuls prérequis Tauri nécessaires au prototype.
12. **Confirmé le 2026-12-20 :** le watch réel a mesuré 2334 frames en 120,001 s à 19,45 frames/s et validé 18 alternances backend avec des délais de 255–259 ms ; le rendu UI reste ouvert.
13. **Confirmé le 2026-12-20 :** StarDeck est resté actualisé pendant `FrontEnd` et pendant ce watch ; les actions, la régénération et la charge ne sont pas validées.
14. **Figé pour la première version MVP :** conserver le comportement de contexte actuel, y compris le retour `Combat` observé en tourelle. Aucune modification de priorité sans nouvelle preuve et décision explicite ; la tourelle n’est pas validée au niveau des champs.
15. **Autorisé le 2026-12-20 :** démarrer le développement local du MVP dans une nouvelle session avec la documentation baseline 2.0 et le [handoff](05-handoff-mvp.md). Cette autorisation ne vaut ni acceptation finale des performances ni distribution publique.

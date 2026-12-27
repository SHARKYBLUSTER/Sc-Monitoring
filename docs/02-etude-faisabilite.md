# SC Monitoring — Étude de faisabilité

> **Archive historique.** Pour l’état courant, voir [06 — Guide de développement](06-guide-developpement.md) et [l’index de documentation](README.md).

- Version du document : 2.0
- Date : 2026-12-20
- Statut : **étude close pour handoff MVP — socle démontré, réserves transférées au backlog**
- Référence produit : [01-cadrage-produit.md](01-cadrage-produit.md)
- Résultats du prototype : [04-rapport-prototype.md](04-rapport-prototype.md)
- Handoff d’implémentation : [05-handoff-mvp.md](05-handoff-mvp.md)

## 1. Résumé exécutif

Le projet est **techniquement faisable** avec le SDK officiel. Le flux gRPC local, les crates Rust, les schémas Protobuf et le viewer Tauri fournissent une base adaptée à une application de monitoring temps réel sous Windows.

La détection dynamique des contextes est également faisable : le schéma expose des états explicites pour la locomotion du personnage, son rôle dans l’équipage et le mode de l’opérateur. Il n’est pas nécessaire de deviner le contexte uniquement à partir de la présence des sous-frames.

Les validations restantes sont transférées au backlog du MVP par décision de l’utilisateur, sans être considérées comme acquises :

1. recette réelle complémentaire avec le build installé et `sc-5.0.4` — `FrontEnd`, `OnFoot`, `Pilot`, `Combat` et 18 transitions backend sont validés ; `Loading`, les autres contextes et le rendu UI restent à tester ;
2. prototype Windows validant le rendu des transitions, le choix des trois écrans, la zone de notification et la charge en ressources.

Le prototype console Rust a compilé et passé les scénarios mock implémentés : deux clients, zéro RPC d’action, authentification, contextes synthétiques, catalogue et comportements `Hang`/`Freeze`. Le 2026-12-20, le mode live a décodé les contextes réels `FrontEnd`, `OnFoot`, `Pilot` et `Combat`. StarDeck s’actualisait pendant `FrontEnd`, ce qui valide la coexistence de base. Un watch réel de 120,001 s a ensuite lu 2334 frames à 19,45 frames/s et capturé 18 alternances `Pilot ↔ Combat`, avec des délais de stabilisation de 255–259 ms. La transition backend et l’anti-rebond sont validés, et l’utilisateur confirme que StarDeck est resté actualisé pendant ce watch ; le rendu UI reste à tester. `Loading` n’a pas été capturé. Les autres contextes, les actions et la régénération StarDeck, l’état `STALE` applicatif, l’interface Windows et les performances restent à valider. Le détail et les limites sont consignés dans le [rapport M0](04-rapport-prototype.md).

Le 2026-12-20, l’utilisateur autorise explicitement le démarrage du MVP dans une nouvelle session en conservant le comportement actuel. La documentation est figée pour ce handoff ; les essais restants deviennent des critères de recette du MVP, pas des preuves déjà obtenues. Voir [05-handoff-mvp.md](05-handoff-mvp.md).

## 2. Sources et méthode

Sources primaires consultées :

- [Star Citizen SDK](https://github.com/cig-oss/starcitizen-sdk), tag `sc-5.0.4` ;
- [Documentation du service de télémétrie](https://github.com/cig-oss/starcitizen-sdk/blob/main/docs/telemetry-service.md) ;
- [Crates Rust du SDK](https://github.com/cig-oss/starcitizen-sdk/blob/main/docs/rust-crates.md) ;
- [Telemetry Viewer](https://github.com/cig-oss/starcitizen-sdk/blob/main/docs/telemetry-viewer.md) ;
- Schémas `api.proto` et `types.proto` du package `sc.game.telemetry.v1` ;
- [StarDeck](https://github.com/cig-oss/sc-stardeck-plugin) ;
- [Prérequis Tauri 2](https://v2.tauri.app/start/prerequisites/), [API Window](https://v2.tauri.app/reference/javascript/api/namespacewindow/), [System Tray](https://v2.tauri.app/learn/system-tray/) et [Single Instance](https://v2.tauri.app/plugin/single-instance/).

La présente étude combine l’analyse de ces sources, un audit en lecture seule du PC, l’exécution du prototype contre `sc-telemetry-mock` et plusieurs passages réels. Le 2026-12-20, les contextes `FrontEnd`, `OnFoot`, `Pilot` et `Combat` du build local ont été décodés avec `sc-5.0.4` ; `Loading` n’a pas été capturé et les autres contextes restent à tester. Sauf mention contraire, les comportements du SDK décrits ci-dessous sont **documentés dans les fichiers du tag `sc-5.0.4`**. Les comportements observés sur mock et les résultats réels sont distingués dans la section 10 et le rapport M0.

L’[issue SDK #5](https://github.com/cig-oss/starcitizen-sdk/issues/5) signale que le site développeur contredit le dépôt sur l’authentification et le débit du flux. Pour l’implémentation, les fichiers `.proto` et la documentation du tag épinglé priment sur le site ; le flux réel reste l’arbitre final. Le débit de 20 Hz reste une valeur documentée par défaut, désormais complétée par une mesure réelle : 19,45 frames/s de réception moyenne sur 120,001 s avec le watch du 2026-12-20. Cette moyenne ne mesure ni les FPS du jeu ni la charge CPU/RAM.

## 3. Audit de l’environnement cible

### 3.1 Jeu et SDK

| Élément | Constat |
|---|---|
| Installation | `C:\Program Files\Roberts Space Industries\StarCitizen\LIVE` |
| Branche | `sc-alpha-5.0.0` |
| Version du build | `5.0.205.33738` |
| Change Perforce demandé | `13468618` |
| Date du build | 18 décembre 2026 |
| SDK disponible | Tags `sc-5.0.0` à `sc-5.0.4` |
| Tag initial recommandé | `sc-5.0.4`, publié le 18 décembre 2026 |
| Schéma SDK | `sc.game.telemetry.v1` |
| État au moment de l’audit | Jeu fermé, aucune connexion TCP détectée sur le port `2942` |
| Configuration | Aucun `user.cfg` trouvé dans `LIVE` ou son arborescence hors logs lors de l’audit ; un réglage dans le profil reste possible et doit être vérifié dans le jeu |

**Point de compatibilité important :** le `SDK_VERSION.md` du tag `sc-5.0.4` indique les révisions Perforce `13359035` pour `api.proto` et `13267051` pour `types.proto`. Le `build_manifest.id` local indique le change `13468618`. Ces sources établissent des révisions différentes, mais pas une incompatibilité : les tests du 2026-12-20 ont décodé les contextes `FrontEnd`, `OnFoot`, `Pilot` et `Combat` du build local et validé 18 transitions continues `Pilot ↔ Combat`, ce qui confirme une compatibilité initiale du menu, de l’acteur à pied, des états de siège et de la stabilisation backend. La recette des autres sous-frames et contextes ainsi que du rendu UI reste nécessaire. Les dépendances devront être épinglées sur un tag, jamais sur la branche `main` flottante.

### 3.2 Outils de développement

| Composant | État détecté | Action requise |
|---|---|---|
| Windows | Build `10.0.26300.10251` | Compatible avec le déploiement Windows visé |
| Git | Présent | Aucun |
| .NET | Runtime Desktop 8.0.28 présent, SDK absent | Non requis pour le choix Tauri ; si WPF est réactivé, installer le SDK .NET 10 LTS et ne pas cibler .NET 8, dont le support est terminé depuis le 10 novembre 2026 |
| Rust / Cargo | `1.100.1` installé, cible `x86_64-pc-windows-msvc` | Aucun ; version épinglée dans `prototype/m0-telemetry/rust-toolchain.toml` |
| Node.js / npm | Node `26.15.1`, npm `11.21.3` installés | Aucun pour les prérequis ; le frontend Tauri reste à créer |
| `protoc` | `36.2` installé | Aucun ; compilation du crate Protobuf validée |
| Visual Studio Build Tools | `17.14.38010.16` avec outils C++ MSVC installés | Aucun ; compilation et édition de liens validées |
| WebView2 Runtime | Présent, version `159.0.4402.72` | Aucun pour les prérequis ; intégration Tauri restant à tester |
| `winget` | Présent, version `1.30.320` | Utilisé pour les prérequis autorisés |

### 3.3 Matériel et écrans

- CPU : AMD Ryzen 7 7800X3D, 16 threads logiques.
- RAM : 31,1 Go.
- GPU : NVIDIA GeForce RTX 4070.
- DPI détecté : 96 DPI sur les trois écrans.

| Écran Windows | Principal | Résolution | Origine détectée |
|---|---:|---:|---|
| `\\.\DISPLAY1` | Non | 1920 × 1080 | `X=635, Y=-1080` |
| `\\.\DISPLAY2` | Oui | 2560 × 1440 | `X=0, Y=0` |
| `\\.\DISPLAY5` | Non | 1024 × 600 | `X=2560, Y=899` |

L’application devra gérer les coordonnées négatives, les origines non alignées et un petit écran de 1024 × 600. Le matériel est confortable pour le prototype, mais cela ne dispense pas de mesurer la consommation de l’application pendant le jeu.

## 4. Faisabilité par domaine

| Domaine | Verdict | Justification et réserve |
|---|---|---|
| Lecture de la télémétrie | Contextes et débit réel validés | Quatre contextes en six passages, puis 2334 frames en 120,001 s à 19,45 frames/s ; autres frames à recette |
| Compatibilité des versions | Partiellement validée | Compatibilité initiale démontrée sur quatre contextes et 18 transitions malgré des révisions Perforce différentes ; compatibilité complète à recette |
| Contextes dynamiques | Quatre contextes réels validés | Corrélation armes ↔ `Combat`/`Pilot` confirmée ; `Loading` et autres contextes à recette |
| Transitions continues | Backend réel validé | 18 alternances, délais 255–259 ms, moyenne 256,8 ms ; rendu UI restant à mesurer |
| Affichage temps réel | Faisable | Charge modérée si le backend ne conserve que la dernière frame et si l’UI est limitée à 5–10 Hz ; interface non commencée |
| Jauges et alertes | Faisable | Nombreuses jauges, instruments, états de systèmes et annunciateurs dans le schéma ; disponibilité réelle à valider |
| Trois écrans | Faisable | API Tauri Window/Monitor et coordonnées natives ; test requis sur la disposition réelle |
| Zone de notification | Faisable | API Tauri System Tray et plugin Single Instance, ou APIs natives WPF selon la stack retenue ; non testé |
| Coexistence avec StarDeck | Coexistence validée sur deux passages | StarDeck actualisé pendant `FrontEnd` et pendant le watch de 18 transitions ; actions, régénération, reconnexion et charge à valider |
| Lecture seule | Quatre contextes réels exécutés | `connect` + `telemetry_stream` direct utilisé sur les flux réels ; compteurs d’actions mock à zéro, pas de compteur serveur réel |
| Absence d’historique | Partiellement validée | Aucun code d’écriture de frames dans le prototype ; inspection après session réelle requise |
| Protection de la passphrase | Faisable, non implémentée dans le prototype | Windows Credential Manager via `keyring` pour l’application ; variable d’environnement temporaire uniquement pour la recette live |
| Usage personnel non commercial | Compatible sous conditions | Licence source-available à respecter, notices et contact requis ; aucun asset CIG avec des icônes originales |
| Exploitation immédiate | Prérequis installés | Prototype console exécuté sur mock puis sur les contextes réels `FrontEnd`, `OnFoot`, `Pilot` et `Combat` ; application Tauri non commencée |

## 5. Données exploitables et limites

### 5.1 Détection du contexte

Les champs suivants permettent une machine à états fiable :

- `game.state` : `FRONT_END`, `LOADING`, `IN_GAME` ;
- `actor.state.locomotion` : `ON_FOOT`, `EVA`, `SEATED` ;
- `actor.state.crew_role` : `PILOT`, `GUNNER`, `CREW` ;
- `actor.state.operator_mode` : vol, combat, tourelle, missiles, scan, minage, navigation quantique, ravitaillement, récupération ;
- `vehicle.state.type` : vaisseau spatial, véhicule terrestre, gravlev ou bateau ;
- `vehicle.state.quantum_travel.state` : arrêt, prêt, alignement, voyage, refroidissement ;
- événements instantanés : apparition, mort, entrée/sortie de siège, réapparition et incapacitation.

La présence de `vehicle`, `weapons` ou `turret` reste utile pour compléter une vue, mais ne doit pas être l’unique critère de contexte.

### 5.2 Widgets disponibles

- **Personnage :** santé, oxygène, faim, hydratation, température, rythme cardiaque, gravité, pression, intoxication, environnement, position, CrimeStat et contrat suivi.
- **Véhicule :** nom et type, vitesse, altitude, altitude radar, vitesse verticale, cap, carburants hydrogène et quantique, jauge G, boost, boucliers globaux et par face, santé/coque, modes, train, VTOL, systèmes et annunciateurs.
- **Quantique :** état, progression de spooling et de calibration, destination, ETA et distance restante lorsque le jeu les fournit.
- **Armes :** preset actif, nom, alimentation, état prêt à tirer et appartenance au preset ; type et nombre de contre-mesures.
- **Tourelle :** vision nocturne/amplification de lumière, complétée par les frames armes, acteur et véhicule lorsqu’elles sont présentes.

**Limite à ne pas masquer :** le schéma `sc.game.telemetry.v1` ne fournit pas, dans les messages analysés, de température ou de munitions détaillées pour chaque arme. Ces widgets ne seront pas promis sans preuve issue d’un flux réel ou d’une autre version du schéma.

### 5.3 Données rares

Le commentaire de `ActorContract.details` dans `types.proto` indique que les détails ne sont envoyés que lorsque leur révision change, avec conservation de la dernière valeur par le client. Ce comportement est **documenté mais pas encore observé sur le flux local**. Le backend devra conserver la dernière valeur en mémoire et la réutiliser, sans l’écrire sur disque. Cette rétention fait partie de l’état courant, pas d’un historique de session.

## 6. Comparaison des architectures

| Option | Atouts | Limites | Appréciation |
|---|---|---|---|
| **Nouvelle application Tauri 2 + Rust + TypeScript** | Réutilise directement les crates ; zone de notification, gestion des écrans et instance unique ; interface web légère ; architecture adaptée au contexte | Prérequis Rust/C++ et WebView2 ; deux langages à maintenir | **Recommandée si la réutilisation du SDK officiel prime** |
| Fork du Telemetry Viewer officiel | Démarrage rapide ; backend Tauri et frontend Vite/Tailwind/uPlot déjà présents | Couplage au viewer brut ; vues contextuelles, zone de notification et écrans à ajouter ; assets et architecture à trier | Solution de secours pour accélérer un prototype |
| **WPF C#/.NET 10 + `.proto` officiels + `Grpc.Tools`** | SDK .NET seul, génération Protobuf embarquée ; excellente intégration Windows native ; pas de WebView2 | Crates Rust inutilisables ; client gRPC, reconnexion, catalogues et vues XAML à implémenter | **Alternative privilégiée pour une installation allégée et une empreinte native** |
| Electron + Node.js/TypeScript | Développement UI rapide ; APIs desktop matures | Intégration SDK moins directe ; empreinte Chromium/Node généralement plus lourde pendant le jeu | Non recommandée pour ce MVP |

Les comparaisons génériques de consommation ne sont pas utilisées comme preuve de performance : seule une mesure réalisée sur le PC cible sera retenue.

## 7. Architecture recommandée

**Backend :** Rust, Tauri 2, Tokio, `sc-telemetry-client`, `sc-telemetry-proto`, `sc-field-catalog` ; `sc-telemetry-mock` pour les tests.

**Read-only strict :** le helper `stream::spawn` est exclu car il interroge `ListTriggerableActions` avant le flux. L’adaptateur utilise `connect` puis `service_client(...).telemetry_stream(...)`, sans RPC préalable. Le prototype console emprunte ce chemin et les compteurs d’appels d’action du mock sont restés à zéro dans les scénarios implémentés. La confirmation sur le flux réel et avec StarDeck reste ouverte.

**Frontend :** TypeScript, React, Vite, Tailwind CSS ; composants SVG pour les jauges et `uPlot` uniquement pour les mini-courbes nécessitant un canvas performant. Le viewer officiel utilise déjà Vite, Tailwind et uPlot.

**Intégration Windows :** APIs Tauri Window/Monitor, System Tray, plugin Single Instance ; Windows Credential Manager via `keyring` pour la passphrase.

**Flux :** le backend reçoit environ 20 frames/s, met à jour un état courant et expose un snapshot compact. Le frontend interroge ce dernier snapshot à 5 Hz par défaut, avec un maximum de 10 Hz, au lieu de recevoir toutes les frames brutes.

**Choix de conception :** créer une application dédiée plutôt que de forker immédiatement tout le viewer. Le viewer reste une référence et une source de modèles de conception. Un fork pourra être envisagé si le prototype démontre un gain significatif sans dette excessive.

### 7.1 Coexistence avec StarDeck

La [documentation RSI](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/telemetry/) confirme que plusieurs applications peuvent être connectées simultanément au service local. StarDeck et SC Monitoring seront donc clients du même serveur `127.0.0.1:2942`, sans écouteur concurrent sur ce port.

La régénération de la passphrase ferme les streams ouverts. Il faudra alors la resaisir dans les deux applications, dont les stockages sont séparés ; SC Monitoring ne lira pas le profil du jeu pour automatiser cette synchronisation. Les actions globales pourront rester activées pour StarDeck, sans ajouter aucune capacité d’action à SC Monitoring. La charge du second flux et ce scénario de régénération seront testés au M0.

### 7.2 Alternative moins intrusive

**WPF C#/.NET 10 + `.proto` officiels + `Grpc.Tools`** est un plan B crédible : seul le SDK .NET 10 est nécessaire, la génération Protobuf est embarquée et l’application native n’utilise pas WebView2. Le prix est la réimplémentation du client gRPC, de la reconnexion, du catalogue et des tests qui sont fournis par les crates Rust.

**Recommandation :** conserver Tauri comme choix primaire pour réutiliser le SDK officiel et limiter ce risque. Choisir WPF si la légèreté de l’installation et l’intégration native priment. Ne pas adopter la bibliothèque tierce `ROBdk97.ScLocalTelemetry` par défaut : malgré un schéma déclaré pour le build local, son historique d’environ un mois, son auteur unique et l’extraction du schéma depuis l’exécutable imposent un audit licence/supply-chain préalable.

## 8. Risques et parades

| Risque | Probabilité | Impact | Parade |
|---|---:|---:|---|
| Incompatibilité entre le build du jeu et le tag SDK | Moyenne | Élevé | Épingler `sc-5.0.4`, tester le flux réel, isoler les protobuf derrière un adaptateur |
| Helper SDK appelant `ListTriggerableActions` | Confirmé dans `stream::spawn` | Moyen | Exclure ce helper, ouvrir `telemetry_stream` directement et vérifier les compteurs du mock |
| Changement de schéma lors d’un patch | Élevée à long terme | Moyen | Versionner l’adaptateur, tests de contrat et procédure de mise à jour SDK |
| Transition de contexte ambiguë ou instable | Moyenne | Élevé | Priorité aux énumérations explicites, anti-rebond de 250 ms, état `UNKNOWN`, tests synthétiques puis réels |
| Charge CPU/mémoire pendant le jeu | Faible à moyenne | Moyen | Dernier snapshot uniquement, UI 5 Hz, pas d’écriture par frame, mesure pendant 30 minutes |
| Fuite de la passphrase | Faible | Élevé | Credential Manager, aucune journalisation, aucune télémétrie dans les logs, loopback uniquement |
| Mauvais positionnement sur les trois écrans | Moyenne | Moyen | Coordonnées physiques, prise en compte du facteur d’échelle, bornage dans la zone de travail et tests réels |
| Non-respect de la licence ou des assets | Faible en usage personnel | Moyen | Projet non commercial, icônes originales, revue de licence avant toute diffusion |
| Fausse promesse de widgets non fournis | Moyenne | Moyen | Mapping schéma → widget et validation sur flux réel avant de figer l’UI |

## 9. Licence et conformité

La licence *Star Citizen Developer Terms and Licence* autorise les projets Star Citizen gratuits et non commerciaux. Le MVP ne comportera ni vente, ni publicité, ni sponsoring, ni paywall. Avant toute intégration, l’intégrateur doit être majeur et accepter ces termes.

Les copies devront inclure la licence et les notices requises, avec identification des modifications. L’application utilisera son propre nom, ses propres icônes et aucun asset CIG/StarDeck. Toute version publique devra être marquée non officielle, indépendante, non approuvée et non supportée par RSI/CIG.

Avant installation, un README devra expliquer la fonction, les limites, les finalités, les destinataires, la rétention et la suppression des données, ainsi qu’un contact support et confidentialité. Le fonctionnement proposé — affichage automatique de données autorisées au joueur concerné, en local et sans action de jeu — est cohérent avec ces principes. Cette analyse reste technique et ne constitue pas un avis juridique.

## 10. Prototype de validation préalable

Le prototype est une étude de faisabilité, pas le début du développement complet.

### Résultats acquis

1. **Stack arbitrée et environnement préparé :** Tauri/Rust retenu, Rust `1.100.1`, Node `26.15.1`, npm `11.21.3`, `protoc 36.2` et Build Tools MSVC `17.14.38010.16` installés avec autorisation. WPF et la bibliothèque tierce ne sont pas installés.
2. **Client mock compilé et exécuté :** `cargo fmt --check`, `cargo check` et `cargo run --release` terminent avec le code `0` ; la compilation release et l’édition de liens MSVC réussissent.
3. **Scénarios mock implémentés validés :** deux clients reçoivent les séquences `[1,2,3]`, le catalogue formate `heart_rate=60 BPM`, une mauvaise passphrase produit `UNAUTHENTICATED`, et les compteurs `ListTriggerableActions`/`TriggerGameAction` restent vides.
4. **Contextes synthétiques validés :** priorités et anti-rebond de 250 ms passent. `Hang` confirme l’absence de frame pendant 5 s avec stream ouvert et `Freeze` confirme une séquence répétée ; l’état `STALE` applicatif et son minuteur ne sont pas encore implémentés.
5. **Mode live exécuté en `FrontEnd` avec StarDeck :** le 2026-12-20, `--live` a lu dix frames du build réel sur `127.0.0.1:2942`, séquences 9800 à 9828, toutes en contexte `FrontEnd`, puis terminé avec `LIVE OK`. StarDeck s’actualisait pendant le test, ce qui valide la coexistence de base. Aucun contenu de frame n’a été journalisé. Cette preuve ne mesure pas le débit et ne couvre pas les actions, la régénération ou la charge StarDeck.
6. **Mode live exécuté en `OnFoot` :** un second passage a lu dix frames réelles, séquences 58216 à 58265, toutes en contexte `OnFoot`, puis terminé avec `LIVE OK`. `Loading` n’apparaît pas dans cette sortie et reste non capturé. Ce passage ne mesure pas le débit et ne contient pas de nouvelle observation StarDeck.
7. **Contextes `Pilot` et `Combat` validés en réel :** quatre passages indépendants aux commandes ont produit un `Pilot` de dix frames et trois `Combat` de dix frames. L’utilisateur confirme la corrélation système d’armes sélectionné ↔ `Combat`, sinon `Pilot`. Ces processus séparés ne mesurent pas une transition continue ni l’anti-rebond réel.
8. **Mode watch validé sur mock :** `--live-watch` compile et le scénario `Pilot → Combat → Pilot` passe avec 45 frames, trois changements bruts et trois stabilisés. Les transitions brutes sont horodatées à 0,013/0,309/0,606 s et les stabilisées à 0,294/0,574/0,870 s. Les durées `0`, `abc` et `3601` sont refusées.
9. **Mode watch validé en réel :** un watch de 120,001 s a lu 2334 frames à 19,45 frames/s et capturé 18 alternances après initialisation, 9 dans chaque sens. Les 19 délais brut → stabilisé, initialisation incluse, sont de 255–259 ms avec une moyenne de 256,8 ms. Le backend est validé et l’utilisateur confirme que StarDeck est resté actualisé pendant ce watch ; le rendu UI, les actions, la régénération et la charge restent à tester.

Les preuves détaillées et les limites sont dans le [rapport M0](04-rapport-prototype.md).

### Recette restante

1. **Poursuivre la recette du jeu réel en lecture seule** : les quatre contextes, les transitions backend et une réception moyenne de 19,45 frames/s sont acquis ; capturer `Loading` au prochain chargement, valider les autres champs et la persistance de la passphrase après redémarrage du jeu.
2. **Recetter les contextes et le rendu restants** : prochain contexte accessible parmi tourelle, gunner, équipage et quantique, puis EVA si possible, armes, mort/réapparition et fermeture du jeu. Mesurer le rendu des transitions lorsque l’UI Tauri existera. Consigner les valeurs techniques nécessaires, sans enregistrer les frames ni de données personnelles.
3. **Compléter la fraîcheur applicative** : implémenter et tester `FRESH`/`STALE`, le seuil de 5 s, le non-reset sur séquence répétée, `EndStream`, `Abort` et la reconnexion.
4. **Valider Windows** : interface Tauri, déplacement sur chacun des trois écrans, coordonnées négatives, petit écran 1024 × 600, réduction dans la zone de notification et instance unique. Un passage temporaire d’un écran à 125 % ou 150 % sera réalisé uniquement avec l’accord de l’utilisateur, puis restauré.
5. **Mesurer pendant au moins 30 minutes** : CPU, mémoire, fraîcheur des données, bascules de contexte et FPS selon le protocole des spécifications, avec StarDeck seul comme référence puis StarDeck + SC Monitoring.
6. **Approfondir la coexistence réelle** : la base avec deux flux et StarDeck actualisé est acquise ; tester maintenant les actions manuelles StarDeck reflétées dans SC Monitoring, la régénération de la passphrase, le redémarrage du jeu et la charge.

### Critères de passage au développement

- Flux réel décodé sans erreur avec le tag SDK choisi.
- Contextes principaux détectés correctement et bascule visible en moins d’une seconde après stabilisation.
- Aucun appel d’action et aucune persistance de télémétrie.
- Positionnement utilisable sur les trois écrans et accès aux réglages depuis la zone de notification.
- Données jamais présentées comme fraîches après 5 secondes sans frame.
- Ressources mesurées et acceptées par l’utilisateur ; cible initiale : moins de 3 % CPU moyen et moins de 300 Mo de RAM pour l’application, à confirmer par le prototype.
- Coexistence validée avec StarDeck : deux flux frais, aucune action émise par SC Monitoring et reconnexion correcte après régénération de la passphrase.

## 11. Conclusion

**GO MVP sur décision explicite de l’utilisateur.** La faisabilité du socle est démontrée : le tag `sc-5.0.4` a décodé `FrontEnd`, `OnFoot`, `Pilot` et `Combat`, 18 transitions backend sont validées avec des délais de 255–259 ms, la réception moyenne est de 19,45 frames/s et StarDeck est resté actualisé pendant `FrontEnd` et le watch. Le comportement actuel est figé pour la première version, y compris le retour `Combat` observé en tourelle, sans prétendre valider les champs techniques de ce contexte.

`Loading`, les autres contextes, le rendu UI, la coexistence StarDeck approfondie, le `STALE` applicatif, Credential Manager, l’intégration Windows et les performances restent dans le backlog. Le développement local du MVP est autorisé dans une nouvelle session ; cette décision ne vaut ni acceptation finale des performances ni autorisation de distribution. Le point de départ est [05-handoff-mvp.md](05-handoff-mvp.md). Tauri 2/Rust/TypeScript reste le choix primaire et WPF/.NET 10 le plan B.

---

*Toute distribution ultérieure devra faire l’objet d’une revue distincte des licences SDK, StarDeck et assets CIG, notamment pour les notices, le contact support/confidentialité et les mentions de marque.*

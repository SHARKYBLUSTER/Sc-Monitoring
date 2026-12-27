# SC Monitoring — MVP local

Application Windows personnelle de monitoring **en lecture seule** pour Star Citizen, avec **commandes vocales** (IA Mistral) pouvant déclencher des actions du jeu via une allowlist fixe.
Projet indépendant et non officiel, gratuit et non commercial, non affilié, non approuvé et non supporté par RSI ou Cloud Imperium Games.

**Version courante : `1.0.0-beta.1` (Beta 1.0).**

## Version et versionnement

Le projet suit [SemVer](https://semver.org/) : `MAJEURE.MINEURE.CORRECTIF`, avec un suffixe de préversion pour les bêtas. Tant que l’application est en développement, les versions `beta.N` précèdent la version stable `1.0.0`.

L’interface lit la version depuis `package.json` via `src/services/version.ts` et l’affiche dans **Connexion > Liaison telemetry > Version SC Monitoring**. Les métadonnées `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` et `src-tauri/tauri.conf.json` sont alignées sur la même version. Pour créer une nouvelle version locale, utiliser `npm version <version> --no-git-tag-version`, puis aligner les métadonnées Rust/Tauri et cette documentation avant de reconstruire le package.

## Documentation du projet

- **Référence courante pour développer :** [docs/06 — Guide de développement](docs/06-guide-developpement.md).
- **Commandes vocales (liste complète avec phrases d’exemple) :** [docs/07 — Référence des commandes vocales](docs/07-reference-commandes-vocales.md).
- **Contraintes pour les agents :** [AGENTS.md](AGENTS.md).
- **Index et statut des documents :** [docs/README.md](docs/README.md). Les documents `docs/01` à `docs/05` sont des archives historiques et ne doivent pas servir de contrat courant.

## Périmètre du MVP

- Tauri 2, Rust, React et TypeScript ; interface locale sans service distant.
- Connexion uniquement à `127.0.0.1:2942` avec le SDK `sc-5.0.4`.
- Appels SDK telemetry limités à `connect` et `service_client(...).telemetry_stream(...)` — la télémétrie reste strictement en lecture seule.
- `TriggerGameAction` autorisé **uniquement** dans le chemin « commandes vocales » (allowlist fixe côté Rust, réglage `voice_commands_enabled`, seuil de confiance LLM) ; `ListTriggerableActions` et `stream::spawn` restent interdits partout.
- Dernière frame en mémoire, snapshot compact interrogé à 2, 5 ou 10 Hz.
- Contextes et stabilisateur de 250 ms repris du prototype M0, avec le contexte `QUANTUM` ajouté pour Quantum/QT.
- Fraîcheur `FRESH` tant qu’une nouvelle séquence arrive en moins de 5 s, `STALE` après 5 s sans progression. `last_progress_unix_ms` distingue la progression de la simple réception d’une frame répétée ; un minuteur frontend applique l’échéance indépendamment du polling. Les vues de monitoring et leurs jauges sont grisées avec un bandeau explicite en `STALE` ou `UNKNOWN`, tandis que Connexion et Réglages restent lisibles.
- Jauges, alertes, vues A pied, Navigation quantique, Scanning et Combat.
- Trois headers sont sélectionnés par `headerModeFor` : **Connexion** et **Réglages** affichent uniquement le logo/menu, sans badge de connexion ; toute autre vue avec `locomotion = seated` utilise le header Combat ; les autres valeurs, dont `on_foot`, conservent le header à quatre jauges par repli. Le header on foot affiche Santé, Oxygène, Faim et Soif : vert de 91 à 100 %, bleu de 50 à 90 %, orange de 30 à 49 % et rouge sous 30 %. Dans le header seated, Coque et Boucliers globaux conservent leurs propres seuils de couleur et les neuf états de `VehiclePowerState` remplacent Faim et Soif : `ON` en bleu, `OFF` en gris et donnée absente en `N/D` gris. Quatre indicateurs `VehicleFlightState` sont placés à gauche de cette grille : `LND`/`AIR` pour `is_landed`, puis les états de déploiement de `gear`, `vtol` et `transformation`. `AIR` et `DEPLOYED` sont verts, `LND`, `DEPLOYING` et `RETRACTING` sont ambre, `RETRACTED` est gris, une donnée absente reste `N/D` et les états inconnus sont gris pointillés. Ces indicateurs sont strictement en lecture seule.
- Bandeau d’alertes en pied de page : compteur total et toutes les alertes côte à côte sur la largeur disponible, critiques en premier.
- Vue A pied (`locomotion = on_foot` ou `eva`) : trois colonnes de même hauteur que Combat, soit 400 px sans bandeau et 358 px avec bandeau à 1024 × 600. Les deux premières cartes remplissent cette hauteur avec neuf mesures extensibles, des arcs de 64 px (52 px avec bandeau) et des espacements accrus. Les titres visibles de Mesures corporelles, Environnement et Position/Juridiction ainsi que les lignes Locomotion, Mode opérateur et Siège sont supprimés, tout en conservant leurs libellés accessibles. Vingt et un éléments sont visibles dans le mock avec contrat, sans défilement à 1024 × 600 avec ou sans bandeau.
- Dans la colonne droite de la vue A pied, Position/Juridiction, une carte sans titre **UEC Balance** avec **Player handle** au-dessus du solde (`uec`, chemin SDK `actor.state.uec_balance`), et **Contrat suivi** occupent ensemble toute la hauteur. Le sous-titre « Présent en mémoire vive uniquement » est retiré de cette vue ; le contrat reste volatil et affiche un état vide lorsqu’il est absent.
- Vue **Centre de connexion** : seulement **Liaison telemetry** et **Contexte détecté**, sans en-tête de carte visible et avec le titre de page conservé uniquement pour l’accessibilité. Les deux panneaux occupent deux colonnes de 400 px sans bandeau et 358 px avec bandeau à 1024 × 600, avec 15 lignes, dont **Version SC Monitoring** (`1.0.0-beta.1`), et les actions de connexion conservées. Le statut est bleu pour **Connecté**, rouge pour **Erreur**, ambre pour **Connexion**, **Passphrase requise** ou une connexion non fraîche, et gris pour **Hors ligne**. Sous 900 px, ils reviennent à une colonne avec défilement vertical naturel.
- Routage automatique quantique : `locomotion = seated` et `operator_mode = quantum_navigation` (Quantum/QT) ouvrent **Navigation quantique** avant les règles Scanning/Combat, avec le stabilisateur de 250 ms conservé. `EVA` affiche également **A pied**, sans vue EVA dédiée.
- Vue **Navigation quantique** : trois colonnes compactes pour les ressources essentielles, la navigation quantique et le vaisseau, avec 25 données visibles sans défilement à 1024 × 600, avec ou sans bandeau, avec le header déterminé par la locomotion et le pied de page applicatif inchangé.
- Vue **Scanning** (contexte `PILOT`, anciennement Pilotage) : elle reprend les deux premières cartes compactes de Combat et remplace la carte Armes par **Vol**, sans titre visible. Huit instruments avec icônes affichent Vitesse, Altitude, Altitude radar, Vitesse verticale, Cap, Accélération, Accélération max et Mode maître. Les valeurs scalaires conservent leur unité sans pourcentage artificiel ; zéro reste affiché et une donnée absente ou inconnue devient `N/D` gris pointillé. Son header suit la règle commune : header Combat en seated et quatre jauges sinon.
- Vue **Combat** : trois colonnes compactes sans titres de carte visibles, avec les libellés **Intégrité du vaisseau**, **FCS et aides de vol** et **Armes** conservés pour l’accessibilité. En seated, l’en-tête conserve deux jauges de 75 px pour Coque et Boucliers globaux, une grille 2 × 2 des quatre états `VehicleFlightState` à gauche et une grille 3 × 3 espacée des neuf booléens `VehiclePowerState`. Dans la première carte, HIT/Proximity puis MISL/RADR occupent deux lignes de voyants de 84 px, espacés de 12 px, au-dessus de quatre histogrammes directionnels également espacés de 12 px. La deuxième carte remplace Assistance proximité et Boost engagé par **Portes** (`OPENED`/`CLOSED`) et **Verrouillage** (`LOCKED`/`UNLOCKED`), puis affiche une jauge horizontale **Réserves de boost** avec les états `OFF`/`ENGAGED`/`CRITICAL`. Dans la carte centrale partagée avec Scanning, `ON`/`Oui` est vert, `OFF`/`Non` rouge et toute autre valeur, y compris `N/D`, grise. `CLOSED` et `LOCKED` sont verts, tandis que `OPENED` et `UNLOCKED` sont rouges. La jauge de boost conserve son échelle de couleur existante. Les panneaux conservent leur hauteur compacte et seule la liste d’armes défile, sans ascenseur du workspace à 1024 × 600.
- **Drug level / intoxication :** le proto SDK fournit un entier `0` à `3`, que le catalogue formate en `SOBER`, `MILD`, `INTOXICATED` ou `OVERDOSED`. Le snapshot conserve les deux représentations (`value` numérique et `text`/`bare` textuelles) ; la carte affiche par exemple `SOBER` avec `Drug level · niveau 0`, sans transformer une absence en zéro.
- Couleurs de dangerosité centralisées pour les neuf cartes de mesures et les cinq lignes Position/Juridiction de la vue A pied : vert normal, bleu vigilance faible, jaune vigilance, orange danger, rouge critique et gris pour `N/D`. La valeur et l’arc des cartes partagent la même couleur ; les informations sans dangerosité propre restent neutres.
- Navigation depuis le menu superposé du logo **Made by the Community** ou le sous-menu **Vues** de la zone de notification, avec suivi automatique conservé. Le menu SC sépare les vues de monitoring d’une section **Application** contenant Connexion, Réglages, le plein écran et Quitter.
- Le menu du logo communautaire se ferme après sélection d’une vue ou d’une action, clic extérieur ou touche Échap, sans décaler le contenu de la page. Les flèches, Début et Fin incluent les actions.
- Plein écran Windows natif optionnel au démarrage et bascule depuis le menu SC ou la zone de notification.
- En-tête sans texte « SC Monitoring », alertes ni badge de connexion, avec le logo communautaire de **70 × 70 px** centré verticalement dans le header et horizontalement dans sa colonne de **70 px**. Le bloc central affiche quatre jauges en on foot, deux jauges d’intégrité, quatre états de vol et neuf états d’alimentation en seated, et il est entièrement masqué dans Connexion/Réglages. Le header conserve **115 px** à 1024 × 600. Le handle n’est plus dans le header : il est affiché dans la carte UEC de la vue A pied et reste vide tant que le serveur ne l’envoie pas.
- Trois écrans ou plus, manifeste `PerMonitorV2`, placement borné à la zone utile en pixels physiques et instance unique.
- Passphrase dans le Credential Manager Windows, jamais affichée ni journalisée.

Aucune frame, aucun événement, aucun contrat et aucune statistique de session ne sont écrits sur disque. Seul le fichier de préférences applicatives est persisté. Le handle du joueur (`context.player_name`, chemin SDK `actor.state.player_name`) est inclus uniquement pour son affichage dans la carte UEC de la vue A pied ; il reste une chaîne vide tant que le serveur ne l’envoie pas. Les FPS, le réseau, le debug, le force-feedback et les autres données d’identité sont exclus du snapshot ; seul le solde UEC (`uec`) explicitement demandé est également inclus pour son affichage dans la vue A pied.

## Prérequis

- Windows 10 ou Windows 11 x64.
- Microsoft Edge WebView2 Runtime déjà installé.
- Star Citizen avec la telemetry activée.
- La passphrase affichée dans le jeu sous **Options > Comms, FOIP, VR & Head Tracking**.
- Pour les commandes vocales : une clé API Mistral (console.mistral.ai) et, pour les actions du jeu, l’option `server.game.telemetry.trigger.actions.enabled = 1` activée dans Star Citizen.
- Pour recompiler : Node.js, Rust MSVC et les outils C++ Visual Studio.

Ne communiquez la passphrase à personne et ne la collez pas dans un chat.

## Utiliser le package local

1. Décompresser `sc-monitoring-mvp.zip` dans un dossier local.
2. Lancer `sc-monitoring.exe`.
3. Ouvrir le menu de l’icône de notification, puis **Vues > Réglages** et la section **Passphrase telemetry**.
4. Coller la passphrase du jeu, puis choisir **Enregistrer et connecter**.
5. Choisir **Vues > Connexion** dans le menu de l’icône pour vérifier la liaison et la fraîcheur.

La connexion automatique est active par défaut. Sans identifiant enregistré, l’application affiche `AUTH_REQUIRED` et ne tente pas de contourner l’authentification. Le bouton **Tester l’identifiant enregistré** interrompt le stream actif, teste en lecture seule via le supervisor, puis ne reprend la connexion qu’en cas de succès et si elle était désirée ; le bouton **Supprimer** efface l’identifiant et déconnecte l’application.

Pour inspecter l’interface sans connexion automatique au démarrage, utiliser `--no-auto-connect`. Ce mode ne lit pas la passphrase au lancement ; les boutons de connexion et de test restent des actions manuelles.

Depuis le dossier du package décompressé :

```bash
./sc-monitoring.exe --no-auto-connect
```

Depuis la racine du projet :

```bash
./src-tauri/target/release/sc-monitoring.exe --no-auto-connect
```

Le logo **Made by the Community** ouvre un menu positionné au-dessus du workspace, sans modifier sa taille ni sa position. La section **VUES** regroupe le suivi automatique et les vues de monitoring ; la section **APPLICATION** place **Connexion** et **Réglages**, puis **Basculer le plein écran** et **Quitter l’application**. Choisir une destination ou une action ferme le menu ; un clic extérieur ou la touche Échap le ferme également. Les flèches, Début, Fin et Tab assurent la navigation clavier, actions comprises. **Quitter** persiste les préférences, arrête le worker telemetry et termine le processus avec le code 0, même si la réduction dans la zone de notification est activée. Aucun indicateur de connexion n’est affiché dans le header. Dans **Vues > Connexion**, le statut est bleu lorsque la connexion est établie avec des données `FRESH`, ambre si les données sont `STALE` ou si leur fraîcheur est `UNKNOWN`, rouge en erreur et gris hors ligne ; le détail de fraîcheur reste visible dans la carte **Liaison telemetry**.

Le texte « Lecture seule · vues dans… » est remplacé dans le pied de page par un bandeau d’alertes horizontal. Le compteur reste visible et toutes les alertes sont affichées côte à côte dans des colonnes de largeur égale, les critiques en premier ; aucune n’est masquée ou limitée à deux. La version du SDK reste à droite et est masquée sous 900 px pour laisser toute la largeur au bandeau.

Le texte « SC Monitoring » reste supprimé de l’en-tête, qui ne contient ni zone d’alertes ni badge de connexion. Le logo communautaire de **70 × 70 px** est centré verticalement dans le header de **115 px** et horizontalement dans sa colonne de **70 px**. Sous 760 px, le logo conserve ce centrage dans sa rangée. Le player handle est retiré du header et affiché dans la carte UEC de la vue A pied, au-dessus du solde. Hors seated et hors Connexion/Réglages, le bloc central de 700 px affiche Santé, Oxygène, Faim et Soif ; leur couleur suit le pourcentage arrondi affiché : vert à partir de 91 %, bleu de 50 à 90 %, orange de 30 à 49 % et rouge sous 30 %. En seated, dans toutes les vues de monitoring, les trois blocs occupent la largeur disponible entre **110 et 1002 px** à 1024 × 600, avec une répartition `space-between` et deux espaces de **87,61 px** : deux jauges à gauche, quatre indicateurs `VehicleFlightState` au centre et neuf indicateurs `VehiclePowerState` à droite. Les cellules de vol mesurent environ **78 px** et celles de puissance **108 px**, soit **25 % de moins** que les 144 px précédents, avec des espacements de **8/6 px** pour le vol et **12 px horizontalement et 6 px verticalement** pour la puissance. `ON` est bleu, `OFF` gris et une valeur absente reste `N/D` gris. Pour le vol, `AIR` et `DEPLOYED` sont verts, `LND`, `DEPLOYING` et `RETRACTING` ambre, `RETRACTED` gris, et les états inconnus gris pointillés. Les jauges de 75 px et la hauteur minimale de 115 px sont conservées. Aucun badge de connexion n’est affiché dans le header ; le bouton de plein écran est uniquement dans le menu SC et le tray. Dans Connexion et Réglages, le bloc central est supprimé et le header ne contient que la marque. Hors seated, les blocs passent sur une seconde ligne sous 760 px ; le header seated utilise son repli vertical sous 900 px. Sous 620 px, le bloc vital utilise deux colonnes ; le bloc Combat empile les jauges, les quatre états de vol et la grille de puissance, qui reste en 3 × 3. Les jauges vitales détaillées existantes partagent cette échelle de couleurs, sans l’appliquer aux jauges techniques.

### Barre des tâches et zone de notification

La fenêtre principale est créée avec `"skipTaskbar": true` dans `src-tauri/tauri.conf.json` : son bouton de fenêtre en cours d’exécution est masqué dans la barre des tâches Windows, y compris après **Afficher** ou une restauration depuis la zone de notification. L’icône de notification reste le point d’accès avec **Vues**, **Afficher**, **Réduire**, **Basculer le plein écran** et **Quitter** ; selon les préférences Windows, elle peut se trouver dans le débordement **Afficher les icônes cachées**. Un raccourci épinglé est distinct du bouton de la fenêtre en cours : s’il existe, il faut le désépingler manuellement, l’application ne le supprime pas. Pour rétablir le bouton normal de la barre des tâches, passer `"skipTaskbar"` à `false` et reconstruire le package local.

### Routage et contenu de la vue quantique

| Condition en suivi automatique | Vue affichée |
| --- | --- |
| `locomotion = on_foot` | **A pied** |
| `locomotion = seated` et `operator_mode = quantum_navigation` | **Navigation quantique** |
| `locomotion = eva` | **A pied**, comme pour `on_foot` |

Le mode `quantum_navigation`, correspondant à Quantum/QT dans le jeu, est détecté uniquement avec `locomotion = seated` et avant les règles de rôle Scanning et Combat. Les autres contextes et le stabilisateur de 250 ms sont conservés. Les destinations restent également sélectionnables manuellement depuis le logo **Made by the Community** et le tray.

| Panneau de la vue quantique | Données |
| --- | --- |
| **1. Ressources essentielles** | Carburant H2, carburant quantique, réserves boost, coque et boucliers |
| **2. Navigation quantique** | État, destination, ETA, distance, alignement, calibration, locomotion, mode opérateur et siège |
| **3. Vaisseau** | Nom, classe, constructeur, type, atterrissage, train, VTOL, transformation, phares et états des portes |

Les jauges de ressources conservent leurs couleurs techniques existantes. Les lignes informatives sont neutres et les données absentes grises. Les 25 éléments sont visibles et contenus dans leurs panneaux à 1024 × 600, sans texte tronqué dans le mock de démonstration.

### Routage et contenu de la vue Scanning

En suivi automatique, le contexte `PILOT` affiche **Scanning**. L’identifiant technique `pilot` est conservé pour le routage et les événements allowlistés ; seul le libellé visible change dans le menu SC et le tray. La vue utilise la variante Scanning de `CombatView`, sans dupliquer les deux premières cartes.

| Panneau de la vue Scanning | Données |
| --- | --- |
| **1. Intégrité du vaisseau** | Les mêmes voyants HIT/Proximity, MISL/RADR et histogrammes directionnels que Combat |
| **2. FCS et aides de vol** | Les mêmes lignes IFCS, portes, verrouillage et jauge horizontale de réserves de boost que Combat |
| **3. Vol** | Huit instruments avec icônes : Vitesse, Altitude, Altitude radar, Vitesse verticale, Cap, Accélération, Accélération max et Mode maître |

Les trois cartes n’ont aucun titre visible ; leurs libellés restent accessibles. À 1024 × 600, les instruments de Vol forment une grille 2 × 4 avec des espacements de 8 px. Les mesures scalaires affichent leur valeur `bare` et leur unité, sans transformer une grandeur sans maximum en jauge ou en pourcentage. Une valeur numérique nulle reste visible ; une mesure absente, `N/A`, `UNKNOWN`, `UNSPECIFIED` ou une sentinelle reconnue affiche `N/D` en gris pointillé. Sous 900 px, les cartes reviennent à une colonne avec défilement vertical naturel ; sous 620 px, les huit instruments passent également à une colonne.

### Routage et contenu de la vue Combat

En suivi automatique, les contextes `COMBAT` et `GUNNER` affichent la même vue compacte. Le stabilisateur de 250 ms et le routage existant `missile` vers Combat sont conservés ; le même mode opérateur à pied ne change pas la vue **A pied**. Les contextes `TURRET` et `CREW` utilisent le repli **Connexion**, leurs vues dédiées étant supprimées.

| Panneau de la vue Combat | Données |
| --- | --- |
| **1. Intégrité du vaisseau** | HIT et Proximity côte à côte, puis MISL et RADR sur une seconde ligne, puis quatre histogrammes directionnels Avant/Arrière/Gauche/Droit. Coque et Boucliers globaux sont dans l’en-tête |
| **2. FCS et aides de vol** | Mode maître, IFCS, stabilité, ESP, compensation de gravité, G-safe, limiteur, croisière, frein spatial, portes, verrouillage et jauge horizontale des réserves de boost |
| **3. Armes** | Armes amorcées `READY`/`SPOOLING`, Gimbal, armes prêtes et totales, preset, liste des armes individuelles avec ascenseur interne, Decoys et Noise fixes |

| État de HIT / Proximity / MISL / RADR | Couleur et animation |
| --- | --- |
| `NOMINAL` ou `OFF` | Bleu, fixe |
| `MINOR_ON` | Jaune, fixe |
| `MINOR_FLASHING` | Jaune, clignotant |
| `MAJOR_ON` | Rouge, fixe |
| `MAJOR_FLASHING` | Rouge, clignotant |
| `UNSPECIFIED`, `UNKNOWN`, valeur absente ou état non reconnu | Gris, fixe |

Les quatre voyants occupent chacun une demi-largeur de leur ligne, avec **84 px** de haut et une pastille de 18 px. Les deux lignes et les quatre histogrammes sont espacés de **12 px**. Seuls `MINOR_FLASHING` et `MAJOR_FLASHING` animent le fond, la bordure et la pastille pendant 1,2 s tandis que le texte reste stable ; `prefers-reduced-motion` désactive cette animation. Les noms SDK complets préfixés par `ANNUNCIATOR_STATE_` sont également reconnus.

| Ratio de Coque / Boucliers globaux | Couleur |
| --- | --- |
| Strictement au-dessus de 90 %, donc 100 % | Bleu |
| De 50 à 90 % inclus | Jaune |
| De 30 % inclus à moins de 50 % | Orange |
| Strictement sous 30 % | Rouge |
| Valeur absente ou invalide | Gris |

Les valeurs des deux jauges de 75 px dans l’en-tête sont centrées géométriquement et affichées en 16 px. Les quatre histogrammes directionnels conservent leur échelle technique existante sous les voyants.

La jauge horizontale **Réserves de boost** utilise l’échelle technique bleu au-dessus de 90 %, jaune de 50 à 90 %, orange de 30 à moins de 50 % et rouge sous 30 %. Elle est donc bleue lorsqu’elle est pleine et `OFF` ; `ENGAGED` est affiché sans changer cette échelle. Le booléen `critical` force le rouge et anime le texte et la barre pendant 1,2 s, tandis qu’une réserve faible sans drapeau critique reste rouge fixe. `prefers-reduced-motion` désactive ce clignotement et une donnée absente reste `N/D` grise.

À 1024 × 600, les panneaux Combat mesurent 400 px sans bandeau et 358 px avec bandeau, sans titre visible. Les **27 éléments** hors liste dans les panneaux, les deux jauges, les quatre indicateurs `VehicleFlightState` et les neuf indicateurs de puissance de l’en-tête restent visibles, sans débordement ni texte tronqué. Dans le mock à six armes, la liste dispose de 226 px avec bandeau et 268 px sans bandeau ; seul son contenu défile interne si nécessaire, sans faire défiler le workspace.

### Couleurs de dangerosité de la vue A pied

Les règles sont centralisées dans `src/services/danger.ts` et appliquées à la valeur, à l’arc et à la bordure des cartes, ainsi qu’au texte des lignes Position/Juridiction. Les consignes explicites de l’utilisateur et les seuils de radiation du catalogue SDK sont prioritaires. Les autres bandes sont des **repères de jeu indicatifs, pas des seuils médicaux validés**, regroupés dans cette table pour être ajustés facilement.

| Donnée | Vert | Bleu | Jaune | Orange | Rouge |
| --- | --- | --- | --- | --- | --- |
| Fréquence cardiaque (BPM) | [60 ; 100] | [50 ; 60[ ou ]100 ; 110] | [40 ; 50[ ou ]110 ; 120] | [30 ; 40[ ou ]120 ; 150] | [0 ; 30[ ou > 150 |
| Température corporelle (°C) | [36,5 ; 37,5] | [36 ; 36,5[ ou ]37,5 ; 38] | [35,5 ; 36[ ou ]38 ; 38,5] | [34,5 ; 35,5[ ou ]38,5 ; 39,5] | [0 ; 34,5[ ou > 39,5 |
| Drug level | 0 | 1 | — | 2 | ≥ 3 |
| Radiation (valeur SDK) | [0 ; 0,3[ | [0,3 ; 0,7[ | — | [0,7 ; 1,5[ | ≥ 1,5 |
| Température externe (°C) | [-20 ; 40] | [-30 ; -20[ ou ]40 ; 50] | [-40 ; -30[ ou ]50 ; 60] | [-60 ; -40[ ou ]60 ; 80] | < -60 ou > 80 |
| Pression (hPa) | [950 ; 1050] | [800 ; 950[ ou ]1050 ; 1100] | [600 ; 800[ ou ]1100 ; 1200] | [400 ; 600[ ou ]1200 ; 1400] | [0 ; 400[ ou > 1400 |
| Gravité (G) | [0,8 ; 1,2] | [0,5 ; 0,8[ ou ]1,2 ; 1,5] | [0,2 ; 0,5[ ou ]1,5 ; 2] | [0 ; 0,2[ ou ]2 ; 4] | > 4 |
| Densité atmosphérique (kg/m³) | [0,8 ; 1,4] | [0,5 ; 0,8[ ou ]1,4 ; 1,8] | [0,2 ; 0,5[ ou ]1,8 ; 2,5] | [0,05 ; 0,2[ ou ]2,5 ; 3,5] | [0 ; 0,05[ ou > 3,5 |
| Atmosphère | `SAFE` / respirable | — | — | — | toute autre valeur connue |
| Juridiction | autre valeur connue | — | — | — | `Ungoverned` |
| Zone d’armistice | `ARMISTICE` | — | — | — | `OPEN` |
| Statut judiciaire | 0 | 1 | 2 | 3 | ≥ 4 |

Les intervalles utilisent la notation française : `[a ; b]` inclut les deux bornes, `[a ; b[` inclut seulement `a` et `]a ; b]` inclut seulement `b`. Une donnée absente, `N/D`, `N/A` ou une sentinelle `---` reste grise. Les valeurs négatives sans sens physique et les niveaux Drug level/CrimeStat non entiers sont également grises. Position et système restent neutres lorsqu’ils sont connus, car ils ne représentent pas un danger à eux seuls. Les lignes Locomotion, Mode opérateur et Siège ne sont plus affichées dans cette vue ; les valeurs du contrat conservent leur présentation nominale. L’échelle des quatre constantes vitales du header on foot et le pied de page sont inchangés.

L’icône de la zone de notification contient le sous-menu **Vues** et les commandes **Afficher**, **Réduire**, **Basculer le plein écran** et **Quitter**. Cette dernière termine réellement l’application, même si la réduction dans la zone de notification est activée. Le réglage **Démarrer en plein écran Windows** applique le plein écran natif au prochain lancement sur l’écran sélectionné ; il est incompatible avec le démarrage réduit. La taille et la position fenêtrées sont conservées pendant les transitions plein écran.

La fermeture de la fenêtre réduit dans cette zone par défaut ; ce comportement est modifiable dans les réglages. Dans **Écrans Windows**, les résolutions, origines et zones utiles sont affichées en pixels physiques. Le placement tient compte de la barre des tâches et borne la fenêtre à la zone utile de l’écran cible, y compris avec des coordonnées négatives ou un écran 1024 × 600. Le minimum de 800 × 500 est appliqué en pixels physiques et les changements de DPI conservent la géométrie actuelle.

## Commandes vocales (IA Mistral)

L’application peut transcrire votre voix et exécuter des commandes dans Star Citizen ou dans l’interface, via l’API Mistral (Voxtral pour la transcription et la synthèse vocale, un modèle LLM Mistral pour classifier l’intention).

1. Dans **Vues > Réglages**, carte **Commandes vocales (IA Mistral)** : enregistrer la clé API Mistral (elle reste dans le Credential Manager Windows, jamais dans `settings.json` ni dans git), choisir le micro et le casque, puis tester.
2. Choisir un raccourci push-to-talk (combinaison clavier ou bouton du HOTAS/joystick, détecté automatiquement) ou utiliser le bouton **Maintenir pour parler**.
3. Pour exécuter des commandes (et pas seulement transcrire), cocher **Commandes vocales actives** et enregistrer. Pour les actions du jeu, activer aussi `server.game.telemetry.trigger.actions.enabled = 1` dans les options Star Citizen.
4. Parler au push-to-talk : « ouvre les portes », « passe en vue combat », « allume les lumières »… Le retour s’affiche au centre de l’écran quelle que soit la vue (délai d’effacement réglable).

Sécurité : seules les actions d’une **allowlist fixe** côté Rust peuvent être déclenchées (les 193 actions du snapshot officiel du plugin `cig-oss/sc-stardeck-plugin`, plus la navigation vers les vues de l’application) ; toute intention hors allowlist ou sous le seuil de confiance est ignorée. Quatre actions destructrices (`v_self_destruct`, `v_eject`, `v_emergency_exit`, `v_jettison_volatile_cargo`) sont incluses sur décision explicite de l’utilisateur — à utiliser en connaissance de cause. La liste complète des commandes avec phrases d’exemple est dans [docs/07 — Référence des commandes vocales](docs/07-reference-commandes-vocales.md).

## Recompiler localement

Dans Git Bash, depuis la racine du projet :

```bash
npm ci
npm run verify
```

`npm run verify` exécute le typage, les tests frontend et Rust, `rustfmt`, Clippy strict, l’audit npm et le build frontend. Pour reconstruire **et** vérifier le package complet, cette commande inclut déjà `verify` :

```bash
npm run verify:app
```

Le build produit :

- `src-tauri/target/release/sc-monitoring.exe` ;
- `release/sc-monitoring-mvp.zip` ;
- `release/sc-monitoring-mvp.sha256`.

Le ZIP contient l’EXE, le README, `AGENTS.md`, les documents `docs/`, le README du prototype et les licences. Le script de package vérifie les entrées exactes, le CRC, le contenu archivé et le hash de l’EXE ; il ne publie et ne déploie rien. Pour régénérer les icônes originales sans dépendance d’imagerie :

```bash
python release/generate_icons.py
```

## Vérifications effectuées

### Lot de préparation courant

- `npm run verify` : **145 tests frontend réussis dans 19 fichiers** et **48 tests Rust réussis**, avec typage TypeScript, `rustfmt --check`, Clippy strict, build frontend et **0 vulnérabilité npm**.
- Contrats croisés vérifiés : fixture du snapshot v2 comparé à la sérialisation Rust, 13 commandes IPC identiques dans Rust et `api.ts`, destinations React/tray dans le même ordre, seuil `STALE` aligné, sélecteurs de grisement du header/workspace/footer et champs `ALLOWED_FIELDS` tous présents dans le catalogue SDK.
- Tests DOM ajoutés pour le minuteur `STALE` entre deux polls, la conservation du contexte après erreur IPC, la récupération au poll suivant, les trois canaux d’erreur réglages/polling/actions, les retries dédiés et de l’écran de chargement, le grisement du header, du workspace et des alertes, la lisibilité de Connexion et la navigation clavier du menu.
- Tests Rust ajoutés pour la récupération après header absent sans perte du contexte ou du contrat, le backoff des streams instables, les deux valeurs de `reconnect`, le timeout global du probe d’identifiant et la normalisation des titres/objectifs de contrat vides.
- Les liens Markdown locaux ont été contrôlés et `git diff --check` ne signale aucune erreur.

### Baseline initiale

- `npm test` : **124 tests frontend réussis dans 15 fichiers**, y compris les deux cartes compactes de Connexion et leurs actions, l’absence de badge dans les headers, les couleurs du statut de Connexion, la version `1.0.0-beta.1` et le handle reçu ou vide dans la carte UEC, les cinq cartes de la vue A pied, les titres masqués, le solde UEC, le contrat sans sous-titre renseigné ou vide, les vues Quantique/Scanning/Combat, le routage EVA vers A pied et son header on foot, l’absence de l’accroche dans Réglages et le refus des anciennes routes Tourelle/Équipage, les trois modes de header et leurs exceptions, les huit instruments de vol, la conservation de zéro et les états absents/inconnus, les quatre voyants bleus/jaunes/rouges/gris, la distinction `ON`/`FLASHING`, les noms SDK complets, les deux jauges d’intégrité, les quatre états `VehicleFlightState`, leurs couleurs par statut et les neuf états `VehiclePowerState` du header Combat, les titres de cartes masqués, les couleurs `ON`/`OFF` et portes/verrouillage de la carte centrale partagée, les énumérations des portes et les seuils/`critical`/`N/D` de la jauge de boost, les sections VUES/APPLICATION du menu SC, les actions plein écran/Quitter, `READY`/`SPOOLING`, les bornes 90/50/30 % de Coque/Boucliers globaux, les quatre histogrammes directionnels et les valeurs absentes sans zéro inventé.
- `npm run test:backend` : **37 tests Rust réussis**, y compris les mocks sans RPC d’action, le tray allowlisté et son libellé Scanning, la conservation de `intoxication`, l’inclusion du solde `uec`, les neuf booléens `VehiclePowerState`, les quatre champs `VehicleFlightState` avec leurs énumérations optionnelles, les énumérations des portes et les ratios/booléens du boost avec préservation des blocs absents, la conservation du handle vide ou reçu dans `context.player_name` avec exclusion des FPS et des champs génériques d’identité, et les routages Combat/Quantique : refus à pied, détection assis et priorité sur les rôles.
- `cargo check --manifest-path src-tauri/Cargo.toml` : succès sans avertissement après corrections.
- `cargo +stable fmt --manifest-path src-tauri/Cargo.toml -- --check` : succès avec le formateur déjà installé, sans ajout de composant.
- Recherche statique : aucun RPC d’action interdit et seul endpoint `127.0.0.1:2942` ; SDK verrouillé sur le commit requis dans `Cargo.lock`.
- Revues indépendantes du socle et de l’itération Windows, avec contre-revue des correctifs DPI/plein écran : aucun bloqueur restant sur les contrats read-only, les DTO, la fraîcheur, les courbes et le placement.
- Revue indépendante des couleurs de dangerosité : câblage et demandes principales confirmés ; les cas `N/A`/`N - D`, les températures négatives invalides et la densité absente du mock ont été corrigés puis retestés.
- `npm run build:app` : build release Windows réussi.
- Contrôle Edge headless de **Centre de connexion** à 1024 × 600 et 320 × 487 : seulement **Liaison telemetry** et **Contexte détecté**, 15 lignes dont **Version SC Monitoring** à `1.0.0-beta.1`, statut **Connecté** en bleu `rgb(88, 215, 255)` et aucun badge dans le header. À 1024 × 600, les panneaux mesurent 358 px et le workspace ne défile pas ; à 320 × 487, la colonne unique défile verticalement sans débordement horizontal.
- Contrôle Edge headless du header à 1024 × 600 et 320 × 487 : image communautaire chargée en 256 × 256, logo de **70 × 70 px**, header de **115 px**, centre vertical du logo à **−0,5 px** du centre du header et aucun badge de connexion. Aucun débordement horizontal n’est mesuré dans les deux formats.
- Contrôle Edge headless de la vue A pied à 1024 × 600 : cinq cartes, neuf mesures et douze lignes Position/UEC/Contrat, 21/21 éléments visibles dans le mock avec contrat, aucun débordement horizontal ou vertical ni texte tronqué, avec et sans bandeau. Les deux premières cartes et la colonne droite de trois panneaux mesurent 400 px sans bandeau et 358 px avec bandeau, exactement comme Combat. La carte UEC est sans titre et affiche **Player handle** au-dessus du solde ; le sous-titre du contrat est absent et les mesures occupent toute la hauteur disponible. Les contrôles responsive ne montrent aucun débordement horizontal ni texte tronqué.
- Contrôle Edge headless de la vue quantique à 1024 × 600 : transitions automatiques `seated + quantum_navigation` puis `on_foot` confirmées dans le mock, 25/25 éléments visibles et contenus dans les trois panneaux de 360 px, aucun débordement, chevauchement ou texte tronqué, avec et sans bandeau.
- Contrôle Edge headless de **Scanning** à 1024, 1000, 950, 901, 900, 800, 761, 760, 620 et 320 px : le menu contient **Scanning** et plus **Pilotage**, les trois cartes n’ont aucun titre visible et la carte Vol contient huit instruments avec huit icônes, sans lignes `field-row` ni contenu Armes. À 1024 × 600, la grille est 2 × 4 avec des espacements de 8 px ; les panneaux mesurent 358 px avec bandeau et 400 px sans bandeau, sans débordement du workspace, chevauchement ou texte tronqué. Les contrôles à 1000, 950 et 901 px restent sans ascenseur ; à partir de 900 px, les colonnes redeviennent naturelles avec défilement vertical, puis les instruments passent à une colonne sous 620 px. Le probe des états inconnus confirme le gris `rgb(140, 165, 181)` et la bordure pointillée.
- Contrôle Edge headless de la carte centrale **Combat** et **Scanning** à 1024 × 600 : `Oui` en vert `rgb(94, 230, 168)`, `Non` en rouge `rgb(255, 113, 133)`, `CLOSED`/`LOCKED` en vert et les autres valeurs en gris `rgb(140, 165, 181)`, sans débordement du workspace dans les deux vues.
- Contrôle Edge headless après suppression des vues, à 1024 × 600 : le menu contient **7 destinations et 2 actions** dans l’ordre attendu, sans **Tourelle**, **Équipage** ni **Combat / Gunner** ; Réglages n’a aucun élément `.eyebrow` ni texte `SC // MONITORING` ; Combat affiche `data-view="combat"` sans ancien libellé et sans débordement horizontal. Les captures et le résultat sont conservés dans le scratchpad de session.
- Contrôle Edge headless du header Combat à 1024, 1000, 950, 901, 900, 800, 761, 760, 620 et 320 px : quatre indicateurs `VehicleFlightState` en 2 × 2 et neuf indicateurs `VehiclePowerState` en 3 × 3, sans chevauchement, débordement horizontal ou texte tronqué. À 1024 × 600, avec et sans bandeau, le header reste à **115 px**, les trois blocs sont répartis par `space-between` entre **110 et 1002 px** avec deux espaces de **87,61 px**, et les boutons de droite mesurent **108,05 px**, soit **25 % de moins** qu’auparavant. Le mock vérifie `AIR`/`DEPLOYED` en vert `rgb(94, 230, 168)`, `DEPLOYING` en ambre `rgb(246, 200, 95)` et `RETRACTED` en gris `rgb(140, 165, 181)` ; un probe confirme aussi le gris pointillé des états inconnus. Le workspace ne défile pas à 1024 × 600 et les captures conservent les trois panneaux compacts, les portes/verrous et la jauge de boost. Hors seated et hors Connexion/Réglages, Santé, Oxygène, Faim et Soif réapparaissent dans l’en-tête ; dans Connexion/Réglages, le bloc central est absent.
- Contrôle Edge headless du menu SC après suppression des vues à 1024 × 600 : sections VUES/APPLICATION conservées, libellé **Combat** unique, anciennes destinations absentes et aucune largeur de document supérieure à la viewport. La navigation clavier et les actions du menu sont couvertes par les tests frontend.
- Test natif UI Automation du menu SC avec `sc-monitoring.exe --no-auto-connect` : PID 22448, `TcpConnectionCount = 0`. Le clic clavier sur **Basculer le plein écran** modifie le style et la géométrie de la fenêtre, puis le second clic restaure exactement le style et les dimensions initiales de 1024 × 600. **Quitter l’application** termine le processus avec le code 0. Les autres parcours WebView2 et le démarrage plein écran configuré restent à valider manuellement.

- Contrôle natif Win32/UI Automation de `"skipTaskbar": true` avec l’exécutable release (`PID 25512`, `--no-auto-connect`) : aucun bouton de fenêtre **SC Monitoring** détecté sur la barre principale ou les barres secondaires au démarrage, après **Réduire**, après **Afficher** et après l’aller-retour plein écran. Le tray expose bien **Afficher**, **Réduire**, **Basculer le plein écran** et **Quitter** ; la fenêtre passe de visible à masquée puis restaurée, le plein écran restaure exactement la géométrie et le style initiaux, et **Quitter** termine avec le code 0. `TcpConnectionCount = 0`. Les preuves sont conservées dans le scratchpad avec `taskbar-tray-actions-reference.ps1`, `taskbar-tray-actions-reference.json` et `taskbar-tray-actions-reference.log`.

Ces résultats ne valent pas validation du contenu visuel WebView2, du Credential Manager réel, des trois écrans ou du jeu.

## Recette manuelle dans le jeu

Cette recette doit être exécutée explicitement par l’utilisateur. Elle ne fait pas partie des tests automatiques.

1. Lancer Star Citizen et activer la telemetry.
2. Lancer SC Monitoring et enregistrer la passphrase dans l’application.
3. Vérifier `FrontEnd`, puis entrer dans l’univers pour vérifier `OnFoot` et l’affichage automatique de **A pied**.
4. Monter dans un vaisseau et vérifier `Pilot` ainsi que l’affichage automatique de **Scanning** : trois cartes sans titre, les deux premières identiques à Combat et huit instruments de vol dans la carte de droite, avec leurs unités et `N/D` gris si une mesure est absente. Passer ensuite en position assise avec le mode opérateur Quantum/QT pour vérifier l’affichage automatique de **Navigation quantique** et ses trois panneaux.
5. Sélectionner puis désélectionner le système d’armes pour vérifier `Combat` et le stabilisateur de 250 ms, puis contrôler le contexte `Gunner` avec la même présentation compacte. Contrôler les trois panneaux sans titres visibles, HIT/Proximity puis MISL/RADR sur deux lignes, les quatre histogrammes Avant/Arrière/Gauche/Droit sous les voyants, `READY`, Gimbal, les compteurs et le preset. Dans la deuxième carte, vérifier `ON`/`Oui` en vert, `OFF`/`Non` en rouge, les autres valeurs en gris, `CLOSED`/`LOCKED` en vert et `OPENED`/`UNLOCKED` en rouge, puis la jauge de boost : bleue pleine et `OFF`, jaune/orange/rouge en se vidant, `ENGAGED` affiché et rouge clignotant uniquement lorsque `critical` est actif. En seated, dans l’en-tête, vérifier les deux jauges Coque et Boucliers globaux, les quatre états `VehicleFlightState` (`LND`/`AIR`, puis les états de déploiement de `gear`, `vtol` et `transformation`) avec leurs couleurs vert/ambre/gris, les trois blocs répartis sur la largeur du header et les neuf états `VehiclePowerState` : `ON` bleu, `OFF` gris et `N/D` gris si le bloc correspondant est absent, sans aucune action de commande. Vérifier les quatre voyants bleus et fixes pour `NOMINAL`/`OFF`, jaunes pour `MINOR_ON`/`MINOR_FLASHING`, rouges pour `MAJOR_ON`/`MAJOR_FLASHING`, avec clignotement uniquement pour `*_FLASHING`, et gris lorsque la donnée est inconnue. Contrôler le centrage des valeurs et les couleurs Coque/Boucliers : bleu au-dessus de 90 %, jaune de 50 à 90 %, orange de 30 à moins de 50 % et rouge sous 30 %. Avec plus de quatre armes, vérifier que seule leur liste défile.
6. Vérifier que les valeurs absentes affichent `N/D`, sans zéro inventé.
7. Ouvrir chaque vue depuis le logo **Made by the Community** et depuis **Vues** dans la zone de notification. Vérifier dans chacune le compteur et toutes les alertes côte à côte dans le bandeau inférieur, puis le centrage du bloc de constantes dans l’en-tête, sa lisibilité et ses couleurs : seuils 91/50/30 dans le header on foot, seuils Coque/Boucliers 90/50/30, quatre états `VehicleFlightState` et neuf états `ON` bleus/`OFF` gris/`N/D` gris dans le header seated. Vérifier que Connexion et Réglages n’affichent que le logo/menu, sans badge ni bloc central, quelle que soit la locomotion. Vérifier qu’aucune alerte n’est présente dans le header. Dans **Centre de connexion**, vérifier que seules les cartes **Liaison telemetry** et **Contexte détecté** restent, sans titre visible, avec les 15 lignes, la version `1.0.0-beta.1`, les couleurs du statut et les actions entièrement accessibles à 1024 × 600. Vérifier que le menu SC se superpose sans décaler la page, présente les sections VUES et APPLICATION, place Connexion/Réglages avec Basculer le plein écran et Quitter l’application, et se ferme après sélection ou action, clic extérieur et Échap. Contrôler la navigation clavier jusqu’aux actions et vérifier qu’aucun bouton de plein écran ne reste dans le header, puis Afficher, Réduire et Quitter dans le tray. Dans la vue A pied en 1024 × 600, vérifier que les cinq cartes, les neuf mesures, les cinq lignes Position/Juridiction, le handle au-dessus du solde UEC et les cinq champs du contrat restent entièrement visibles sans défilement, que les deux premières cartes et la colonne droite de trois panneaux sont alignées sur la hauteur Combat, que les titres et lignes supprimés sont bien absents, que la carte UEC est sans titre et que le contrat affiche titre, objectif, progression, révision et mise à jour en attente sans le sous-titre « Présent en mémoire vive uniquement ». Dans la vue Navigation quantique, vérifier les 25 données des ressources, de la navigation et du vaisseau, ainsi que le contexte `Seated`/`Quantum`, sans défilement ni texte tronqué. Dans la vue Scanning, vérifier les huit instruments et leurs unités, la conservation de zéro, les états `N/D`, l’absence de titres et de contenu Armes, ainsi que l’alignement des trois cartes à 1024 × 600. Dans la vue Combat, vérifier les 27 éléments hors liste, l’absence de titres, les portes/verrous, la jauge de boost et ses couleurs/`critical`, les deux jauges, les quatre indicateurs `VehicleFlightState` et les neuf indicateurs `VehiclePowerState` de l’en-tête, la lisibilité et le clignotement des quatre voyants, la présence de `READY`, Gimbal, des compteurs et du preset, ainsi que le défilement interne des armes sans ascenseur du workspace. Contrôler aussi les couleurs et leurs libellés accessibles selon le tableau de dangerosité, notamment `Ungoverned`, `OPEN`, une atmosphère non safe et les niveaux Drug level/CrimeStat.
8. Vérifier que le logo communautaire de **70 × 70 px** est centré verticalement dans le header de **115 px**, qu’aucun badge de connexion n’y est affiché et qu’aucun handle ne reste dans le header. Vérifier que le player handle reste vide avant sa réception, puis apparaît dans la carte UEC de la vue A pied, au-dessus du solde. Tester le plein écran dans les deux sens depuis le menu SC et le tray, le démarrage configuré et la restauration de la taille fenêtrée. Vérifier que **Quitter l’application** dans le menu SC et **Quitter** dans le tray terminent l’application même avec la réduction dans le tray activée, et que le statut de la vue Connexion passe à l’ambre si les données cessent d’être fraîches sans déconnexion.
9. Vérifier sur chacun des trois écrans que le bouton de la fenêtre en cours **SC Monitoring** est absent de la barre des tâches, y compris après **Réduire** puis **Afficher** dans la zone de notification et après un aller-retour plein écran. Ouvrir le débordement **Afficher les icônes cachées** si l’icône n’est pas promue, et vérifier que les quatre commandes du tray restent accessibles. Distinguer ce bouton d’un éventuel raccourci épinglé, qui doit être désépinglé manuellement si souhaité. Vérifier ensuite les coordonnées négatives, les zones utiles, le DPI et le placement après redémarrage.
10. Si StarDeck est utilisé, vérifier sa coexistence. SC Monitoring ne doit découvrir ou déclencher aucune action.

Restes à valider en conditions réelles : basculement des trois headers selon la locomotion, `Loading`, `Gunner`, `Crew`, `EVA`, navigation quantique, instruments de vol de Scanning, voyants HIT/Proximity/MISL/RADR, neuf états `VehiclePowerState`, quatre états `VehicleFlightState`, portes/verrous, réserves et état `critical` du boost, champs FCS/armes, repli des contextes `TURRET`/`CREW` vers Connexion, reconnexion après incident, rendu WebView2, charge CPU/RAM et comportement prolongé. Le contexte `Combat` observé avec le système d’armes est conservé pour cette V1 ; l’algorithme ne doit pas être changé sans nouvelle preuve et décision explicite.

## Licence et notices

Le SDK et ses adaptations sont couverts par `LICENSE-SDK.txt`. Les modifications et notices sont décrites dans `NOTICE-SDK.txt`. Ce package est réservé à un usage local personnel ; toute distribution publique nécessite une revue complète des licences tierces et une autorisation explicite. Le logo « Made by the Community » est une image fournie par l’utilisateur, optimisée en 256 × 256 pour ce package local ; ses droits restent ceux de son propriétaire et toute redistribution publique nécessite également une revue de cette image.

# SC Monitoring — Rapport du prototype M0

> **Archive historique.** Pour l’état courant, voir [06 — Guide de développement](06-guide-developpement.md) et [l’index de documentation](README.md).

- Version du document : 2.0
- Date : 2026-12-20
- Statut : **rapport M0 clos pour handoff MVP — preuves acquises et réserves transférées, sans validation exhaustive**
- Références : [Cadrage produit](01-cadrage-produit.md), [Étude de faisabilité](02-etude-faisabilite.md), [Spécifications techniques](03-specifications-techniques.md)
- Prototype : [prototype/m0-telemetry](../prototype/m0-telemetry/README.md)
- Handoff d’implémentation : [05-handoff-mvp.md](05-handoff-mvp.md)

## 1. Verdict

Le socle technique est encourageant : les crates officiels du SDK compilent avec la toolchain Windows installée, le flux direct `TelemetryStream` fonctionne contre le mock officiel et les premiers scénarios de contexte, d’authentification et de clients simultanés passent.

Le 2026-12-20, le mode live a décodé le build réel en contextes `FrontEnd`, `OnFoot`, `Pilot` et `Combat`. Quatre passages indépendants confirment la corrélation système d’armes sélectionné → `Combat`, sinon → `Pilot`. Un watch continu de 120,001 s a ensuite lu 2334 frames à 19,45 frames/s et capturé 18 alternances réelles : 9 `Combat → Pilot` et 9 `Pilot → Combat`. Les délais brut → stabilisé sont de 255 à 259 ms, moyenne 256,8 ms. La transition backend et l’anti-rebond sont donc validés en réel ; le rendu UI reste à tester. `Loading` demeure non capturé.

Ces preuves ne couvrent pas tout le MVP. Le 2026-12-20, l’utilisateur autorise néanmoins son développement local dans une nouvelle session en figeant le comportement actuel ; les limites ci-dessous deviennent le backlog de recette, pas des validations implicites.

| Domaine | Verdict au 2026-12-20 |
|---|---|
| Compilation Rust/MSVC et dépendances SDK épinglées | **Validé** |
| Scénarios mock implémentés | **Validés** |
| Compatibilité avec le build réel `5.0.205.33738` | **Partiellement validée** : `FrontEnd`, `OnFoot`, `Pilot` et `Combat` décodés avec `sc-5.0.4` |
| Coexistence réelle avec StarDeck | **Validée sur deux passages** : affichage actualisé pendant `FrontEnd` et le watch de 18 transitions ; actions, régénération et charge ouverts |
| Détection des contextes sur le flux réel | **`FrontEnd`, `OnFoot`, `Pilot` et `Combat` validés** ; `Loading` non capturé, autres contextes non testés |
| Tourelle | **Comportement actuel accepté pour le MVP, champs non validés** : retour `Combat` observé ; algorithme figé sans nouvelle preuve |
| Transitions continues et anti-rebond réel | **Backend validé** : 18 alternances, délais 255–259 ms ; rendu UI à tester |
| Débit de réception réel | **Mesuré** : 2334 frames en 120,001 s, moyenne 19,45 frames/s |
| Mécanisme `STALE` applicatif complet | **Non implémenté dans la console** |
| Interface Tauri, React et snapshot IPC | **Non commencée** |
| Trois écrans, DPI, zone de notification, instance unique | **Non commencés** |
| Credential Manager et reconnexion applicative | **Non commencés** |
| CPU, RAM, latence et FPS | **Non mesurés** |

**Décision du 2026-12-20 :** l’utilisateur autorise le MVP local dans une nouvelle session avec le comportement actuel figé. Les jalons et critères restant sont détaillés dans [05-handoff-mvp.md](05-handoff-mvp.md) ; cette autorisation ne vaut ni validation exhaustive du M0 ni distribution publique.

## 2. Configuration et versions

| Élément | Valeur retenue ou installée | État de la preuve |
|---|---|---|
| Jeu | Branche `sc-alpha-5.0.0`, build `5.0.205.33738`, change Perforce `13468618` | Contextes `FrontEnd`, `OnFoot`, `Pilot` et `Combat` décodés ; recette complète ouverte |
| Répertoire du jeu | `C:\Program Files\Roberts Space Industries\StarCitizen\LIVE` | Audité |
| SDK | Tag `sc-5.0.4` pour les quatre crates | Épinglé dans `Cargo.toml` |
| Révision SDK verrouillée | Commit `6142464dc436238ea2b69ba714de5605272742ea` | Présent dans `Cargo.lock` |
| Schéma | `sc.game.telemetry.v1` | Décodage réel `FrontEnd`, `OnFoot`, `Pilot` et `Combat` validé ; autres frames à recette |
| Rust / Cargo | `1.100.1`, cible `x86_64-pc-windows-msvc` | Installés et utilisés |
| Node.js / npm | Node `26.15.1`, npm `11.21.3` | Installés ; aucun frontend créé à ce stade |
| Protobuf | `protoc 36.2` | Installé et utilisé par la compilation |
| Visual Studio Build Tools | `17.14.38010.16`, outils C++ MSVC | Installation et édition de liens validées |
| WebView2 Runtime | `159.0.4402.72` | Détecté ; aucune interface Tauri testée |

Les révisions Perforce du SDK et du build local restent différentes. Le tag `sc-5.0.4` a désormais décodé les contextes `FrontEnd`, `OnFoot`, `Pilot` et `Combat` du change `13468618`, ainsi que 18 transitions continues `Pilot ↔ Combat` ; cela démontre une compatibilité initiale du menu, de l’acteur à pied, des états de siège et de la stabilisation backend, pas encore celle de toutes les sous-frames, de tous les contextes ou du rendu UI.

## 3. Implémentation du prototype

### 3.1 Chemin read-only

Le prototype utilise directement :

```rust
let link = connect(addr, Some(&passphrase)).await?;
let mut client = service_client(&link);
let stream = client
    .telemetry_stream(TelemetryStreamRequest {})
    .await?
    .into_inner();
```

Le helper `stream::spawn` est volontairement exclu : dans le tag analysé, il appelle `ListTriggerableActions` avant d’ouvrir le flux. Or SC Monitoring ne doit ni découvrir ni déclencher d’actions.

`connect` n’effectue pas de RPC dans le code analysé. Avec une mauvaise passphrase, `UNAUTHENTICATED` peut apparaître soit à l’ouverture du stream, soit à la première lecture `stream.message()` ; le prototype traite ces deux cas.

### 3.2 Contexte

`src/context.rs` implémente l’ordre spécifié : menu/chargement, locomotion, puis tourelle/combat/rôle pour un acteur assis. Un stabilisateur conserve le dernier contexte stable pendant 250 ms.

Les tests synthétiques couvrent notamment :

- `FRONT_END`, `LOADING`, `ON_FOOT`, `EVA` ;
- `PILOT`, `COMBAT`, `TURRET`, `GUNNER`, `CREW` et `UNKNOWN` ;
- la priorité de `COMBAT` sur le rôle pilote ou gunner ;
- la présence de la frame `turret` pour distinguer `TURRET` de `GUNNER` ;
- l’anti-rebond à 249 ms puis 250 ms.

Ces tests prouvent l’algorithme sur des frames synthétiques, pas sa pertinence sur les valeurs réellement émises par le jeu.

### 3.3 Mode live optionnel

Le mode `--live` a été compilé puis exécuté lors de plusieurs passages contre le jeu le 2026-12-20, en contextes `FrontEnd`, `OnFoot`, `Pilot` et `Combat` ; les résultats sont détaillés en sections 4.2 à 4.4. Il :

- utilise uniquement `127.0.0.1:2942`, sans possibilité de configurer une adresse distante ;
- lit la passphrase depuis la variable locale temporaire `SC_TELEMETRY_PASSPHRASE` ;
- lit dix frames avec un timeout de 15 secondes par frame ;
- affiche seulement l’index, la séquence et le **contexte brut**, sans stabilisateur ;
- n’enregistre ni frame ni passphrase.

Le mode `--live-watch [secondes]` observe un même flux pendant 1 à 3600 secondes, avec 120 secondes par défaut. Il horodate chaque changement de contexte brut et stabilisé, affiche un point toutes les 5 secondes et calcule une moyenne de réception en frames/s. Il utilise le même chemin read-only et la même adresse loopback. Sa transition mock est validée en section 4.1 et son premier essai réel de 120,001 s est détaillé en section 4.5.

La variable d’environnement est un mécanisme de recette temporaire, pas le stockage final. L’application devra utiliser Windows Credential Manager et effacer les copies sensibles lorsque possible.

## 4. Preuves obtenues

### 4.1 Scénarios mock

Commandes exécutées depuis le dépôt, toutes terminées avec le code de sortie `0` :

```bash
cargo fmt --manifest-path prototype/m0-telemetry/Cargo.toml -- --check
cargo check --manifest-path prototype/m0-telemetry/Cargo.toml
cargo run --release --manifest-path prototype/m0-telemetry/Cargo.toml
```

Dernière sortie obtenue :

```text
=== SC Monitoring M0 — prototype read-only ===
CONTEXTS OK: transitions ordonnées et anti-rebond de 250 ms
client B: sequences=[1, 2, 3], heart_rates=[60.0, 61.0, 62.0]
client A: sequences=[1, 2, 3], heart_rates=[60.0, 61.0, 62.0]
CATALOGUE OK: heart_rate=60 BPM
COEXISTENCE MOCK OK: deux streams, zéro RPC d’action
AUTH OK: mauvaise passphrase refusée avec UNAUTHENTICATED
HANG OK: aucune nouvelle frame pendant 5 s, stream toujours ouvert; état STALE applicatif à implémenter
FREEZE OK: séquence répétée détectée; minuteur de fraîcheur applicatif à implémenter
LIVE WATCH début: durée=1.500s, stabilisation=250ms
LIVE WATCH raw t=0.013s frame=1 sequence=Some(1) context=Pilot
LIVE WATCH stable t=0.294s frame=15 sequence=Some(15) context=Pilot raw=Pilot
LIVE WATCH raw t=0.309s frame=16 sequence=Some(16) context=Combat
LIVE WATCH stable t=0.574s frame=29 sequence=Some(29) context=Combat raw=Combat
LIVE WATCH raw t=0.606s frame=31 sequence=Some(31) context=Pilot
LIVE WATCH stable t=0.870s frame=44 sequence=Some(44) context=Pilot raw=Pilot
WATCH MOCK OK: Pilot -> Combat -> Pilot, 45 frames, 3 changements bruts, 3 stabilisés
M0 OK: tous les scénarios mock implémentés sont passés
```

| Scénario | Preuve obtenue | Limite explicite |
|---|---|---|
| Deux clients simultanés | Deux ouvertures de stream ; séquences `[1,2,3]` et valeurs synthétiques identiques chez A et B | Ne prouve pas encore la coexistence avec StarDeck |
| Zéro RPC d’action | Compteurs `list_actions_calls` et `trigger_calls` vides après les scénarios | Preuve sur mock et sur ce chemin de code, pas un audit du jeu réel |
| Catalogue | `heart_rate` formaté en `60 BPM` avec `sc-field-catalog` | Un seul champ vérifié |
| Authentification | Mauvaise passphrase refusée avec `UNAUTHENTICATED` | Régénération et reconnexion réelles non testées |
| `AfterFrames::Hang` | Aucune frame pendant 5 s alors que le stream reste ouvert | Condition brute observée ; aucun état `STALE` applicatif ou bandeau UI |
| `AfterFrames::Freeze` | Deux frames portent la même séquence et la même valeur | Le non-reset du minuteur de fraîcheur reste à implémenter et tester |
| Observation continue `Pilot → Combat → Pilot` | 45 frames, trois changements bruts et trois stabilisés ; transitions brutes à 0,013/0,309/0,606 s puis stabilisées à 0,294/0,574/0,870 s | Preuve mock uniquement ; transition réelle et latence de rendu restant à mesurer |
| Compilation | `cargo check`, build release et édition de liens MSVC réussis | Aucun packaging Tauri réalisé |
| Validation des arguments watch | Durées `0`, `abc` et `3601` refusées avec code de sortie `1` | Bornes 1–3600 s validées ; aucune connexion réelle effectuée pour ces tests |

Les scénarios `EndStream`, `Abort`, la reconnexion après indisponibilité et la régénération de la passphrase ne sont pas encore couverts par ce prototype.

### 4.2 Preuve réelle initiale — `FrontEnd` du 2026-12-20

Le mode `--live` a été exécuté contre le build `5.0.205.33738` avec les crates du tag `sc-5.0.4`, sur `127.0.0.1:2942`.

| Mesure | Résultat observé |
|---|---|
| Frames lues | 10 sur 10, sans erreur de décodage |
| Séquences | De `Some(9800)` à `Some(9828)` |
| Contexte brut | `FrontEnd` sur les dix frames |
| Fin du programme | `LIVE OK: dix frames lues via TelemetryStream uniquement, sans journalisation du contenu` |

Extrait de la sortie transmise :

```text
LIVE frame=1 sequence=Some(9800) context=FrontEnd
LIVE frame=2 sequence=Some(9803) context=FrontEnd
...
LIVE frame=10 sequence=Some(9828) context=FrontEnd
LIVE OK: dix frames lues via TelemetryStream uniquement, sans journalisation du contenu
```

Cette preuve valide l’activation du service, l’acceptation de la passphrase, la connexion loopback, le décodage Protobuf initial et la détection `FrontEnd` sur le build installé. Elle ne mesure **pas** le débit : la sortie ne contient aucun horodatage et les séquences ne sont pas des timestamps. Prise isolément, elle ne valide ni `Loading`, ni `OnFoot`, ni les contextes véhicule, ni le stabilisateur, ni la fraîcheur, ni la reconnexion. L’utilisateur a confirmé séparément que StarDeck s’actualisait pendant le test : la coexistence de base est validée pour ce passage, pas encore les actions, la régénération de la passphrase, la reconnexion ou la charge.

### 4.3 Preuve réelle — `OnFoot` du 2026-12-20

Un second passage du mode `--live` a été exécuté contre le même build et le même tag SDK.

| Mesure | Résultat observé |
|---|---|
| Frames lues | 10 sur 10, sans erreur de décodage |
| Séquences | De `Some(58216)` à `Some(58265)` |
| Contexte brut | `OnFoot` sur les dix frames |
| Fin du programme | `LIVE OK` |

Extrait de la sortie transmise :

```text
LIVE frame=1 sequence=Some(58216) context=OnFoot
LIVE frame=2 sequence=Some(58222) context=OnFoot
...
LIVE frame=10 sequence=Some(58265) context=OnFoot
LIVE OK: dix frames lues via TelemetryStream uniquement, sans journalisation du contenu
```

Cette preuve valide le décodage des champs `game.state` et `actor.state` nécessaires à la détection `OnFoot` sur le build installé. `Loading` est absent de cette sortie : il est marqué **non capturé**, pas incompatible. Le passage ne mesure toujours pas le débit et ne valide ni les constantes vitales, ni les widgets acteur, ni le stabilisateur, ni la fraîcheur ou la reconnexion. Aucune nouvelle observation StarDeck n’a été transmise pour ce passage ; la coexistence de base reste celle confirmée en section 4.2.

### 4.4 Preuves réelles — `Pilot` et `Combat` du 2026-12-20

Quatre exécutions indépendantes du mode `--live` ont été réalisées aux commandes du vaisseau. Toutes ont lu dix frames et terminé avec `LIVE OK`.

| Passage | Contexte observé | Séquences | Frames | Statut |
|---|---|---|---:|---|
| 1 | `Combat` | 112922 à 112964 | 10 | **Validé** |
| 2 | `Pilot` | 140489 à 140525 | 10 | **Validé** |
| 3 | `Combat` | 144265 à 144302 | 10 | **Validé** |
| 4 | `Combat` | 156669 à 156708 | 10 | **Validé** |

L’utilisateur observe que le système d’armes sélectionné donne `Combat` et que son absence donne `Pilot`. Cette corrélation fonctionnelle est cohérente avec la priorité implémentée : `operator_mode = COMBAT` ou `MISSILE` avant l’évaluation de `crew_role = PILOT`. Les sorties ne contiennent pas les valeurs brutes d’`operator_mode` ; la corrélation avec ce champ précis repose donc sur le code et l’observation utilisateur, pas sur un enregistrement des frames.

Ces passages valident les contextes et leur correspondance fonctionnelle, mais **pas** une transition dans un même stream : chaque exécution est indépendante et `--live` affiche le contexte brut sans stabilisateur. Ils ne mesurent ni l’anti-rebond réel, ni la latence de bascule, ni le débit. Aucune observation StarDeck n’a été transmise pour ces quatre passages.

### 4.5 Preuve réelle continue — `Pilot ↔ Combat` du 2026-12-20

Le mode `--live-watch 120` a été exécuté aux commandes du vaisseau pendant que l’utilisateur alternait le système d’armes, sans relancer le binaire.

| Mesure | Résultat calculé à partir de la sortie transmise |
|---|---|
| Durée | 120,001 s |
| Frames reçues | 2334, sans erreur de décodage |
| Réception moyenne | **19,45 frames/s** |
| Lignes `raw` / `stable` | 19 / 19, initialisation incluse |
| Alternances après initialisation | **18** : 9 `Combat → Pilot` et 9 `Pilot → Combat` |
| Délai brut → stabilisé | **255 à 259 ms**, moyenne **256,8 ms** |
| Contexte final | `Combat` |
| Fin du programme | `LIVE WATCH OK` |

Extrait représentatif :

```text
LIVE WATCH raw t=0.000s frame=1 sequence=Some(245349) context=Combat
LIVE WATCH stable t=0.257s frame=6 sequence=Some(245370) context=Combat raw=Combat
LIVE WATCH raw t=7.103s frame=139 sequence=Some(245872) context=Pilot
LIVE WATCH stable t=7.359s frame=144 sequence=Some(245891) context=Pilot raw=Pilot
LIVE WATCH raw t=9.977s frame=195 sequence=Some(246083) context=Combat
LIVE WATCH heartbeat t=10.079s frames=197 sequence=Some(246091) context=Pilot raw=Combat
LIVE WATCH stable t=10.236s frame=200 sequence=Some(246103) context=Combat raw=Combat
```

Les 19 changements bruts et stabilisés incluent l’état initial `Combat` et sa stabilisation depuis `Unknown`. Les **18 alternances** correspondent aux actions utilisateur suivantes. Le heartbeat de 10,079 s affiche `context=Pilot raw=Combat` parce qu’il se situe entre le changement brut de 9,977 s et la stabilisation de 10,236 s : conserver l’ancien contexte stable pendant 250 ms est le comportement attendu, pas une incohérence.

Cette preuve valide la détection continue, les transitions backend et l’anti-rebond de 250 ms sur le flux réel. La moyenne de 19,45 frames/s est cohérente avec le débit documenté d’environ 20 Hz ; ce n’est ni une mesure de FPS du jeu ni une mesure de charge CPU/RAM. La latence de rendu d’une interface et le critère « visible en moins d’1 s après stabilisation » restent non testés, aucune UI n’existant à ce stade. L’utilisateur a confirmé ensuite que StarDeck est resté actualisé pendant ce watch : la coexistence est validée pendant `FrontEnd` et pendant les 18 transitions. Les actions, la régénération de la passphrase, la reconnexion et la charge restent à tester.

## 5. Couverture des exigences M0

| Exigence | Statut | Preuve ou travail restant |
|---|---|---|
| Lecture seule stricte | **Partiellement validée** | Flux réels `FrontEnd`, `OnFoot`, `Pilot` et `Combat` ouverts par le chemin direct ; compteurs mock à zéro, mais aucun compteur serveur réel |
| Absence d’historique | **Partiellement validée** | Sessions réelles sans journalisation du contenu selon le programme ; inspection disque restant à faire |
| Contextes automatiques | **`FrontEnd`, `OnFoot`, `Pilot` et `Combat` réels validés** | Corrélation armes sélectionnées ↔ `Combat` confirmée ; `Loading` et autres contextes à recette |
| Transitions continues / anti-rebond | **Backend réel validé** | 18 alternances, délais 255–259 ms, moyenne 256,8 ms ; rendu UI restant à mesurer |
| Débit de réception | **Mesuré sur 120 s** | 2334 frames, moyenne 19,45 frames/s ; mesure ponctuelle à confirmer sur d’autres contextes |
| Fraîcheur à 5 s | **Non validée applicativement** | Implémenter l’état, le minuteur et le non-reset sur séquence répétée |
| Deux clients / StarDeck | **Coexistence validée sur deux passages** | StarDeck actualisé pendant `FrontEnd` et le watch de 18 transitions ; actions, régénération, reconnexion et charge restant à tester |
| Passphrase protégée | **Non validée** | Remplacer la variable temporaire par Credential Manager dans l’application |
| Reconnexion | **Non validée** | Couvrir indisponibilité, fermeture, redémarrage et régénération |
| Armes à pied | **Non validées** | Chercher un critère fiable sur flux réel ; aucun panneau promis sans preuve |
| Quantique, EVA, équipage, tourelle | **Non validés en réel** | Recette lorsque ces situations sont accessibles |
| Interface et snapshot | **Non commencés** | Créer le socle Tauri seulement après le GO M0 |
| Écrans, DPI, tray, instance unique | **Non commencés** | Prototype Windows puis tests sur les trois écrans |
| Performances | **Non mesurées** | Protocole 30 minutes et comparaison FPS avec StarDeck |

## 6. Protocole des tests réels

### 6.1 Préparation par l’utilisateur

1. Démarrer Star Citizen et StarDeck. Pour les tests de coexistence, laisser StarDeck connecté et observer son affichage pendant la lecture du prototype.
2. Dans **Options > Comms, FOIP, VR & Head Tracking**, activer manuellement la télémétrie du jeu. `Game Telemetry Actions` peut rester activé pour StarDeck ; SC Monitoring ne l’utilisera pas.
3. Copier la passphrase localement. **Ne la coller ni dans le chat, ni dans une commande, ni dans un fichier de compte rendu.**
4. Dans un terminal Git Bash local, exécute **cette ligne seule** :

```bash
read -r -s -p "Passphrase telemetry : " SC_TELEMETRY_PASSPHRASE; export SC_TELEMETRY_PASSPHRASE; printf '\n'
```

À l’invite, colle la passphrase puis appuie sur Entrée : rien ne s’affichera. Ne colle pas cette ligne en même temps que le bloc suivant, afin que le terminal ne confonde pas les commandes avec le secret.

5. Lance ensuite le binaire déjà compilé, puis supprime la variable :

```bash
/e/GITHUB/Sharky/SCMonitoring/prototype/m0-telemetry/target/release/sc-monitoring-m0.exe --live
unset SC_TELEMETRY_PASSPHRASE
```

La passphrase est lue par `read -s` et n’apparaît pas dans la commande. La variable est propre à ce terminal et à ses processus enfants ; elle doit être supprimée avec `unset` après le test.

### 6.2 Résultat du test initial — `FrontEnd` validé

- Dix lignes `LIVE frame=...` ont été produites, puis `LIVE OK`.
- Les séquences ont progressé de 9800 à 9828 sans erreur de décodage.
- Le contexte brut était `FrontEnd` sur les dix frames, cohérent avec un jeu resté au menu.
- L’acceptation de la passphrase et la connexion au service réel sont validées pour ce passage.

L’utilisateur a confirmé après coup que StarDeck continuait d’afficher des données actualisées pendant le test : la coexistence de base est validée pour ce passage. Ce test ne valide ni le débit, ni les actions StarDeck, ni la régénération de la passphrase, ni l’anti-rebond en conditions réelles, ni la reconnexion, ni l’interface Windows.

Pour les prochains essais, en cas d’`UNAUTHENTICATED`, il faut arrêter les tentatives et vérifier localement la passphrase. En cas d’`UNAVAILABLE`, vérifier que le jeu est chargé et que la télémétrie est activée. Ne communiquer que le code d’erreur et le contexte technique, jamais le secret.

### 6.3 Recette des contextes

Le watch `Pilot ↔ Combat` est validé côté backend en section 4.5. Les prochaines recettes portent sur un contexte accessible parmi `Turret`, `Gunner`, `Crew` et le quantique, ainsi que sur `Loading` lors d’un prochain chargement. Pour observer un nouveau contexte en continu, redéfinir localement la passphrase puis lancer :

```bash
/e/GITHUB/Sharky/SCMonitoring/prototype/m0-telemetry/target/release/sc-monitoring-m0.exe --live-watch 120
```

Exécuter `unset SC_TELEMETRY_PASSPHRASE` après le watch et relever les lignes `raw`/`stable`, la moyenne de réception et l’observation StarDeck. Le rendu des transitions dans une interface sera testé lorsque le socle Tauri existera ; le mode `--live` reste utile pour les instantanés de dix frames.

| Situation | Résultat attendu | Résultat observé | Statut |
|---|---|---|---|
| Menu | `FrontEnd` | Dix frames `FrontEnd`, séquences 9800 à 9828 | **Validé pour ce passage** |
| Chargement | `Loading` | Absent de la sortie `OnFoot` transmise | **Non capturé — à retenter** |
| Personnage à pied | `OnFoot` | Dix frames `OnFoot`, séquences 58216 à 58265 | **Validé pour ce passage** |
| EVA | `Eva` | À renseigner | Ouvert |
| Siège pilote en vol | `Pilot` | Dix frames, séquences 140489 à 140525 | **Validé pour ce passage** |
| Mode combat ou missiles | `Combat` | Trois passages de dix frames : 112922–112964, 144265–144302, 156669–156708 | **Validé sur trois passages** |
| Transition `Pilot ↔ Combat` dans un même flux | Changement brut puis stabilisé après 250 ms | 18 alternances, délais 255–259 ms, moyenne 256,8 ms | **Backend validé** |
| Rendu de la transition dans l’UI | Visible en moins d’1 s après stabilisation | Aucune interface à ce stade | Non testé |
| Tourelle | `Turret` | À renseigner | Ouvert |
| Gunner sans tourelle | `Gunner` | À renseigner | Ouvert |
| Poste d’équipage | `Crew` | À renseigner | Ouvert |
| Voyage quantique | Contexte de siège + données quantique à vérifier | À renseigner | Ouvert |
| Fermeture du jeu | Erreur ou fin de stream, sans ancienne donnée présentée comme fraîche | À renseigner | Ouvert |

Une situation inaccessible reste **« non validée en réel »**. Les valeurs `locomotion`, `crew_role`, `operator_mode` et la présence des sous-frames devront être consignées lors d’un mode diagnostic ultérieur si le contexte brut est incorrect ou `Unknown`.

### 6.4 Coexistence StarDeck à approfondir

La coexistence de base étant confirmée pour le test initial, les points suivants restent à approfondir :

1. Répéter l’observation lors des prochains contextes et vérifier l’absence de conflit sur le port `2942`.
2. Avec les actions activées pour StarDeck, déclencher manuellement une action depuis StarDeck et observer son reflet dans le jeu et les données lues par SC Monitoring.
3. Régénérer la passphrase seulement lors d’un test dédié : les streams doivent se fermer. Le prototype actuel ne gère pas encore `AUTH_REQUIRED` ni une reconnexion applicative ; ce critère reste donc ouvert.
4. Redémarrer le jeu et vérifier la reconnexion dans les deux applications.
5. Réaliser ensuite les mesures CPU/RAM et le protocole FPS comparatif des spécifications.

## 7. Limites et risques restants

- **Compatibilité :** les contextes `FrontEnd`, `OnFoot`, `Pilot` et `Combat` sont décodés malgré des révisions Perforce différentes ; les autres sous-frames et contextes restent à valider.
- **Fraîcheur :** les tests `Hang` et `Freeze` observent les conditions brutes, pas encore la machine à états `FRESH`/`STALE` exigée par les spécifications.
- **Contextes :** `FrontEnd`, `OnFoot`, `Pilot` et `Combat` ont été observés en réel ; `Loading` n’a pas été capturé et les autres énumérations et frames rares restent à recette.
- **Transitions :** le backend réel est validé sur 18 alternances avec des délais de 255–259 ms ; le rendu UI et la latence visible après stabilisation restent à mesurer.
- **Secret :** la variable d’environnement du prototype n’est pas une solution de stockage finale.
- **Windows :** Tauri, WebView2, PerMonitorV2, les coordonnées négatives, le petit écran 1024 × 600, le tray et l’instance unique n’ont pas été exercés.
- **Performance :** aucune consommation CPU/RAM, latence de rendu ou perte de FPS n’a été mesurée.
- **Conformité :** le contact support/confidentialité reste à définir avant toute installation de l’application finale ; la licence et les notices SDK sont présentes dans le prototype.

## 8. Conclusion

Le prototype lève le risque principal de compilation, démontre qu’un client Rust minimal peut ouvrir deux flux read-only sur le mock officiel sans appeler les RPC d’action, et a décodé les contextes réels `FrontEnd`, `OnFoot`, `Pilot` et `Combat`. Le watch réel a mesuré 2334 frames en 120,001 s à 19,45 frames/s et validé 18 alternances avec des délais de stabilisation de 255–259 ms. StarDeck est resté actualisé pendant `FrontEnd` et ce watch. La corrélation système d’armes ↔ `Combat` et l’anti-rebond backend sont confirmés.

**Clôture pour handoff :** la documentation baseline 2.0 est figée et le comportement actuel est conservé pour la première version MVP, y compris le retour `Combat` observé en tourelle sans validation des champs. L’utilisateur autorise le développement local dans une nouvelle session. `Loading`, les autres contextes, le rendu UI, le `STALE` applicatif, Credential Manager, la coexistence StarDeck approfondie, l’intégration Windows et les performances sont transférés dans le backlog de [05-handoff-mvp.md](05-handoff-mvp.md), sans être réputés validés.

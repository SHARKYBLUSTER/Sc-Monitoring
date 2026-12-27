# SC Monitoring — Cadrage produit

> **Archive historique.** Pour l’état courant, voir [06 — Guide de développement](06-guide-developpement.md) et [l’index de documentation](README.md).

- Version du document : 2.0
- Date : 2026-12-20
- Statut : **baseline produit figée pour démarrer le MVP ; comportement de contexte actuel conservé**
- Destination initiale : usage personnel
- Handoff d’implémentation : [05-handoff-mvp.md](05-handoff-mvp.md)

## 1. Vision

SC Monitoring est une application companion Windows qui affiche, sur un écran séparé de celui du jeu, un tableau de bord Star Citizen temps réel, contextuel et en lecture seule.

L’application doit permettre de comprendre instantanément l’état de son personnage ou de son vaisseau sans quitter le jeu et sans intervention manuelle pour changer de vue.

## 2. Proposition de valeur

- Affichage dynamique selon le contexte : personnage à pied, vaisseau, armes, tourelle, etc.
- Informations présentées sous forme de jauges, valeurs et indicateurs directement lisibles.
- Application logicielle utilisable sur l’un des trois écrans du PC, sans matériel Elgato obligatoire.
- Fonctionnement local et lecture seule : aucune action envoyée au jeu et aucune télémétrie transmise à un serveur.
- Absence d’historique : seule la situation courante est présentée.

Le [Telemetry Viewer du SDK](https://github.com/cig-oss/starcitizen-sdk) sert de référence technique pour les données brutes. [StarDeck](https://github.com/cig-oss/sc-stardeck-plugin) sert de référence fonctionnelle pour les jauges et indicateurs, sans reprendre ses boutons d’action.

## 3. Utilisateur et environnement

- Utilisateur initial unique : le commanditaire.
- PC Windows équipé de trois écrans.
- Star Citizen installé sur le même PC.
- StarDeck peut être utilisé simultanément : les deux applications devront partager le service local sans conflit de port ni action émise par SC Monitoring.
- L’application doit pouvoir être déplacée ou configurée pour s’afficher sur l’écran choisi.
- Une icône dans la zone de notification Windows donne accès à l’application et à ses réglages.

## 4. Cas d’usage du MVP

### UC-01 — Configurer la connexion

L’utilisateur active la télémétrie dans Star Citizen, copie la passphrase puis la saisit dans SC Monitoring. L’application teste la connexion en lecture seule et affiche le résultat.

### UC-02 — Surveiller le personnage à pied

Lorsque le contexte personnage est détecté, l’application présente les widgets relatifs à l’acteur et à ses constantes vitales, selon les données fournies par le jeu.

### UC-03 — Surveiller un vaisseau

Lorsque le contexte véhicule est détecté, l’application bascule automatiquement vers les instruments du vaisseau : vitesse, altitude, carburant, boucliers, coque et autres données disponibles.

### UC-04 — Surveiller les armes ou une tourelle

Lorsque les données correspondantes sont actives, l’application présente une vue adaptée aux armes ou à la tourelle. Les widgets exacts seront définis après analyse des schémas et essai avec le jeu. Pour les armes à pied, un panneau dédié ne sera activé que si le prototype identifie un critère fiable d’arme active.

### UC-05 — Gérer les transitions et pertes de connexion

L’application distingue au minimum les états `Hors ligne`, `Connexion`, `Connecté` et `Données obsolètes`. Elle ne présente jamais une ancienne valeur comme une valeur actuelle.

### UC-06 — Choisir l’écran et régler l’application

Depuis les réglages, l’utilisateur choisit l’écran cible, les unités et les seuils d’alerte. Les préférences sont conservées, pas les frames de télémétrie.

### UC-07 — Réduire l’application

L’utilisateur peut réduire SC Monitoring dans la zone de notification et rouvrir la fenêtre ou les réglages depuis l’icône.

## 5. Périmètre du MVP

### Inclus

- Connexion au service gRPC local avec passphrase.
- Lecture du flux de télémétrie et reconnexion automatique.
- Détection automatique du contexte et bascule des vues.
- Vues automatiques soignées pour les contextes pris en charge.
- Jauges, valeurs numériques, indicateurs temps réel et alertes visuelles.
- Choix de l’écran, mémorisation de la position et gestion des réglages.
- Icône dans la zone de notification Windows.
- Stockage protégé de la passphrase et exclusion de celle-ci des logs.
- Conservation des préférences uniquement.

### Exclu

- Enregistrement des sessions, historique et statistiques.
- Boutons d’action, déclenchement d’actions et automatisation.
- Personnalisation libre des dispositions : les vues du MVP sont automatiques et fixes.
- Cloud, comptes utilisateurs et consultation à distance.
- Collecte ou agrégation de données d’autres joueurs.
- Modification du jeu ou lecture de sa mémoire.
- Développement d’un plugin Stream Deck.
- Distribution publique dans le MVP.

## 6. Exigences transverses

- Rester en connexion loopback ; ne pas exposer le service de télémétrie sur le réseau.
- Ne jamais appeler l’RPC de déclenchement d’actions.
- Ne pas écrire les frames sur disque. Un petit tampon circulaire en mémoire est autorisé pour les graphiques temps réel et doit être effacé à la fermeture ou à la déconnexion.
- Limiter le rafraîchissement graphique et éviter de transmettre inutilement toutes les frames brutes à l’interface.
- Gérer plusieurs écrans et les différences de DPI Windows.
- Isoler l’intégration du SDK derrière une couche d’adaptation, car les schémas peuvent changer à chaque patch.
- Utiliser un tag SDK explicitement validé avec le build exact du jeu, puis réévaluer ce choix à chaque patch.

## 7. Critères d’acceptation produit

- Les changements de contexte normaux provoquent la bascule automatique de la vue sans action de l’utilisateur.
- Les informations essentielles sont lisibles sur l’écran choisi pendant le jeu.
- Les états de connexion et les données obsolètes sont visibles.
- Les préférences et l’écran cible sont restaurés après redémarrage.
- Aucune frame n’est persistée et aucune action n’est envoyée au jeu.
- L’impact sur les ressources et les performances du jeu est mesuré lors du prototype et jugé acceptable par l’utilisateur.
- La coexistence avec StarDeck est validée : deux flux à jour, aucune action émise par SC Monitoring et resynchronisation manuelle de la passphrase dans les deux applications si elle est régénérée.

## 8. Points à valider pendant l’étude de faisabilité

- Version exacte de Star Citizen et tag du SDK compatible.
- Données réellement disponibles dans chaque contexte et règles fiables de détection.
- Capacité de la stack choisie à gérer écrans multiples, DPI et zone de notification.
- Coût CPU/mémoire d’un flux d’environ 20 frames par seconde.
- Prérequis de développement absents du PC et procédure d’installation.

## 9. Décision de baseline MVP du 2026-12-20

L’utilisateur autorise le démarrage d’une première version MVP dans une nouvelle session et demande de figer la documentation pour ce handoff. Le comportement de contexte actuellement implémenté est conservé, y compris la corrélation `Pilot`/`Combat` et le retour `Combat` observé en tourelle. Cette décision ne valide pas les champs techniques de la tourelle et n’interdit pas une révision ultérieure sur preuve.

Les points non testés — `Loading`, autres contextes, rendu UI, `STALE` applicatif, Credential Manager, écrans, performances et coexistence StarDeck approfondie — sont transférés dans le backlog du MVP. Ils ne sont pas présentés comme validés. L’autorisation concerne le développement local, pas une distribution publique ni une acceptation finale des performances.

Le point de départ et les contraintes d’implémentation sont consignés dans [05-handoff-mvp.md](05-handoff-mvp.md).

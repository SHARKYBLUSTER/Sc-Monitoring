# Instructions pour les agents

## Référence courante

- Lire `docs/06-guide-developpement.md` avant toute modification structurelle.
- Les documents `docs/01` à `docs/05` sont des archives historiques, pas le contrat courant.
- Le projet est sous `E:\GITHUB\Sharky\SCMonitoring` ; en Git Bash : `/e/GITHUB/Sharky/SCMonitoring`.

## Contraintes non négociables

- Télémétrie strictement read-only : uniquement `connect` et `service_client(...).telemetry_stream(...)` sur `127.0.0.1:2942`.
- Ne jamais ajouter `TriggerGameAction`, `ListTriggerableActions` ou `stream::spawn`, et ne pas modifier le checkout du SDK.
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

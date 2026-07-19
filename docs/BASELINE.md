# Baseline restaurée — 19 juillet 2026

## Provenance

La source de Neuribrain Watch a été restaurée depuis la sauvegarde VPS automatique locale la plus
récente disponible au moment de l'opération. Seul le répertoire applicatif déployé a été extrait.

Éléments volontairement exclus :

- `node_modules` de production ;
- base SQLite et fichiers WAL ;
- journaux Nginx ;
- base géographique MMDB ;
- fichiers `.env` et paramètres Cloudflare ;
- clés API, secrets, cookies et données réelles de visiteurs.

Les dépendances ont été reconstruites localement avec `npm ci`.

## Contrôles de référence

| Contrôle | Résultat |
|---|---|
| Installation reproductible | Réussie |
| Build des assets locaux | Réussi |
| Tests Node | 27/27 réussis |
| Audit npm production | 0 vulnérabilité signalée |
| Recherche de fichiers sensibles | Aucun fichier sensible détecté |
| Données de démonstration | Synthétiques uniquement |

## Limites connues

- SQLite repose sur l'API expérimentale intégrée à Node 24 et affiche un avertissement pendant
  certains tests.
- La file d'analyse en cours est mémoire-only : un redémarrage conserve les rapports terminés mais
  interrompt le travail actif.
- L'analyse GPT est centrée sur une IP ou un événement ; elle n'est pas encore conversationnelle.
- Il n'existe pas encore de rapport périodique ni de briefing global GPT.
- La démo publique, le dépôt distant et la vidéo de concours restent à produire.

Cette baseline est le point de départ Git. Les données déployées sur le VPS ne constituent jamais
la source de développement.

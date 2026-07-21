# Neuribrain WATCH

WATCH transforme les journaux HTTP d’un VPS en incidents compréhensibles : trafic, erreurs,
latence, menaces, automatisations et nouvelles origines. Les journaux restent sur le serveur ;
les analyses OpenAI reçoivent uniquement un dossier borné et expurgé, avec `store: false`.

[Essayer la démonstration publique](https://neuribrain.com/watch/) · Version `0.19.0`

**OpenAI Build Week 2026 · Developer Tools** — [fiche jury et scénario vidéo](docs/OPENAI-BUILD-WEEK-SUBMISSION.md)

![WATCH Center](docs/assets/watch-center-openai-desktop-2026-07-21.png)

## Installation en une commande

Sur un VPS Ubuntu 22.04/24.04 ou Debian 12+ disposant de `systemd` :

```bash
curl -fsSL https://raw.githubusercontent.com/patmail/neuribrain-watch/main/install.sh | sudo bash
```

L’installeur vérifie le VPS, installe les dépendances, utilise Nginx ou Apache s’il est présent
(sinon installe Nginx), crée le service isolé, SQLite et le collecteur, puis affiche :

- l’URL HTTPS du dashboard ;
- l’empreinte du certificat initial ;
- un code d’appairage temporaire à saisir dans le navigateur.

Pour connaître l’état ou connecter un autre appareil :

```bash
sudo neuribrain-watch-access status
sudo neuribrain-watch-access connect
```

Le backend Node reste exclusivement sur `127.0.0.1:3205`. Nginx ou Apache publie le dashboard
sur le port HTTPS `8443`. Le certificat auto-signé initial doit être remplacé par un certificat
public pour une exposition Internet durable.

## Ce que WATCH montre

- un WATCH Center live séparant valeurs courantes et incidents archivés non acquittés ;
- six vues métier avec navigation du signal vers la cause puis les preuves ;
- une carte mondiale locale, sans service de géolocalisation tiers ;
- des rapports GPT avec faits, impact, recommandation et acquittement ;
- des analyses ponctuelles d’IP ou de requête, confirmées avant tout appel API payant ;
- une prévisualisation contrôlée de remédiation avec approbation et rollback.

La question libre, la planification et l’exécution automatique des recommandations sont encore des
prévisualisations dans la version Build Week. L’analyse ponctuelle nécessite une clé
`OPENAI_API_KEY` conservée uniquement dans `/etc/neuribrain/watch.env` en mode `0600`.

## GPT-5.6 et Codex

GPT-5.6 intervient là où une simple agrégation de métriques ne suffit plus : WATCH construit un
dossier d’incident borné, retire les paramètres d’URL et les en-têtes sensibles, puis demande au
modèle de distinguer les faits, l’impact et les recommandations. Les consultations déjà mises en
cache restent gratuites ; tout nouvel appel ponctuel demande une confirmation explicite.

Codex a servi de poste de pilotage d’ingénierie pendant la Build Week : conception de la navigation
en trois niveaux, séparation stricte entre données live et incidents archivés, audit des routes et
de l’authentification, génération des tests, validation des installateurs Nginx/Apache en VM vierge,
analyse de la consommation de ressources et préparation de la release publique. Les décisions de
sécurité et les limites du prototype sont documentées, plutôt que masquées derrière la démo.

Décisions clés prises avec Codex :

- conserver les journaux et SQLite sur le VPS ;
- n’envoyer à GPT-5.6 que des dossiers expurgés avec `store: false` ;
- séparer l’état live des incidents historiques non acquittés ;
- exiger une approbation humaine avant tout appel payant ou remédiation future ;
- exclure entièrement les producteurs de données synthétiques de l’archive de production.

## Architecture et confidentialité

- ingestion passive d’un journal JSON dédié Nginx ou Apache ;
- suppression des query strings avant stockage ;
- aucune collecte de cookies, autorisations ou corps de requête ;
- SQLite locale avec rétention configurable ;
- service systemd sans privilèges et système de fichiers protégé ;
- code d’appairage à usage unique, hashé avec `scrypt` ;
- jetons de session aléatoires dont seul le hash SHA-256 est stocké ;
- cookies `Secure`, `HttpOnly`, `SameSite=Strict` et protection CSRF ;
- aucun scan actif, aucune riposte contre les visiteurs.

La démonstration publique utilise des données synthétiques. L’archive de production publiée dans
la release exclut les seeds, producteurs et scénarios de simulation.

## Compatibilité validée

- Ubuntu Server 24.04.3 ;
- Nginx 1.24 ;
- Apache 2.4.58 ;
- architectures x86-64 et ARM64 acceptées par le précontrôle ;
- 76 tests automatisés, build reproductible et audit npm sans vulnérabilité connue.

## Développement local

```bash
npm ci
npm test
npm run build
npm audit --omit=dev
```

Le mode de démonstration local est explicitement séparé du runtime de production. Voir
[`deploy/install/README.md`](deploy/install/README.md) pour l’installation, la mise à niveau,
le rollback et la désinstallation.

## Documentation

- [Audit de sécurité](docs/SECURITY-AUDIT-2026-07-21.md)
- [Validation Nginx et Apache](docs/INSTALLER-VALIDATION-2026-07-21.md)
- [Empreinte de ressources](docs/RESOURCE-FOOTPRINT.md)
- [Cahier des charges Build Week](docs/CAHIER-DES-CHARGES.md)
- [Checklist de soumission OpenAI](docs/OPENAI-SUBMISSION-CHECKLIST.md)
- [Fiche Devpost et scénario vidéo](docs/OPENAI-BUILD-WEEK-SUBMISSION.md)

## Licence

[MIT](LICENSE)

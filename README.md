# Neuribrain Watch

Neuribrain Watch est un observatoire privé et passif du trafic web. Il transforme des journaux
HTTP minimisés en indicateurs lisibles, fiches d'enquête et analyses assistées par GPT-5.6, sans
donner au modèle un accès direct aux journaux, à SQLite ou au serveur.

## État du projet

- Source restaurée le 19 juillet 2026 depuis la dernière sauvegarde VPS locale vérifiée.
- Données de production, journaux, bases SQLite, secrets et configuration d'identité exclus.
- Version de référence : `0.16.0`.
- Build reproductible et 59 tests automatisés réussis.
- Projet privé en cours de préparation pour l'OpenAI Build Week 2026.

Le produit déployé reste protégé par Cloudflare Access et par une validation JWT applicative.
Le mode de démonstration local n'utilise que des événements synthétiques. Son jeu de données
contient environ 355 000 requêtes sur un an, un trafic saisonnier avec plusieurs vagues et incidents historiques, et six scénarios guidés avec analyses IA préchargées :
campagne légitime, scan nocturne, panne applicative, scraping distribué, crawl de moteurs et
tâche programmée.

## Fonctionnalités existantes

- ingestion passive d'un journal JSON minimisé ;
- suppression des query strings avant stockage ;
- classification prudente des humains possibles, robots, scanners et automatisations ;
- enrichissement géographique local ;
- vues cohérentes par axe : trafic et fiabilité, origines, automatisation, menaces et état système ;
- périodes rapides ou personnalisées et filtres intégrés à la carte, classement des pays avec
  drapeaux SVG locaux et démo géographiquement dispersée ;
- accueil volontairement épuré : assistant GPT, six signaux actionnables et carte mondiale ;
- débit et comparaison temporelle, taux d’erreur, latence p95, menaces par origine distincte,
  part automatisée et nouvelles origines dans l’historique disponible ;
- veille GPT-5.6 proactive, synthèse cohérente avec les six indicateurs, historique en liste et acquittement des rapports prioritaires de démonstration ;
- prévisualisation sécurisée d'un circuit de remédiation GPT-5.6/Codex avec approbation, vérification et rollback, sans mutation réelle depuis la démo publique ;
- tags et suppression ciblée d'une IP ;
- analyses GPT-5.6 d'une IP ou d'un événement avec dossier borné ;
- Structured Outputs, cache local, file asynchrone et `store: false` ;
- authentification Cloudflare Access en production ;
- interface responsive sans dépendance cartographique distante.

## Prérequis

- Node.js 24 ou supérieur ;
- npm ;
- une base DB-IP City Lite MMDB pour la géolocalisation locale, facultative en démo ;
- une clé API OpenAI uniquement si les analyses GPT doivent être exécutées.

## Démarrage local

```powershell
npm ci
npm run dev
```

Le script de développement désactive l'authentification et injecte des données synthétiques. Ce
mode est interdit lorsque `NODE_ENV=production`.

## Vérifications

```powershell
npm test
npm run build
npm audit --omit=dev
```

## Configuration

Voir `.env.example`. Les secrets ne sont jamais placés dans Git. En production, la clé OpenAI et
les paramètres Cloudflare Access sont fournis par un fichier d'environnement root hors du dépôt.

## Documentation

- [État initial restauré](docs/BASELINE.md)
- [Cahier des charges Build Week](docs/CAHIER-DES-CHARGES.md)

## Sécurité et confidentialité

Watch est un outil défensif et passif. Il ne scanne pas les visiteurs, ne tente aucune riposte et
ne présente jamais une géolocalisation réseau comme une position physique exacte. Les chemins,
User-Agents et autres valeurs issues du trafic sont des données non fiables, jamais des
instructions pour le modèle.

La démonstration publique ne doit contenir que des domaines, identités, événements et adresses IP
de documentation ou entièrement synthétiques.

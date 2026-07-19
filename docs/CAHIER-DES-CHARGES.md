# Cahier des charges — Neuribrain Watch Build Week

- **Version :** 0.2
- **Date :** 19 juillet 2026
- **Statut :** cadrage actif, prototype public v0.10.0
- **Cible immédiate :** soumission OpenAI Build Week 2026
- **Cible produit :** outil viable pour indépendants, petites équipes web et auto-hébergeurs

## 1. Vision produit

Neuribrain Watch doit devenir un observatoire de trafic web privé, compréhensible et assisté par
GPT-5.6. Il aide une personne qui exploite un site ou une petite infrastructure à comprendre ce
qui se passe réellement : pics de trafic, robots, scanners, erreurs, comportements récurrents et
signaux inhabituels.

La promesse n'est pas de remplacer un SOC ou de garantir qu'une requête est malveillante. La
promesse est de transformer des données techniques minimisées en enquêtes explicables et en
actions prudentes, sans imposer un SIEM coûteux et sans envoyer des journaux bruts à une IA.

**Proposition de valeur :**

> Neuribrain Watch transforme un trafic web minimisé en explications et enquêtes actionnables,
> tout en gardant les journaux, les secrets et les décisions sensibles sous le contrôle de
> l'exploitant.

## 2. Objectifs

### 2.1 Objectifs concours

- rendre GPT-5.6 immédiatement visible et central dans l'expérience ;
- produire une démonstration publique autonome et sans donnée réelle ;
- montrer une intégration OpenAI utile, bornée, traçable et respectueuse de la vie privée ;
- offrir un scénario complet compréhensible en moins de deux minutes ;
- fournir un dépôt propre, testable et documenté ;
- expliquer clairement le problème, l'approche technique et l'impact potentiel.

### 2.2 Objectifs produit

- permettre une exploration naturelle du dashboard par conversation ;
- détecter et expliquer les variations importantes entre deux périodes ;
- produire des briefings et rapports périodiques ;
- conserver une distinction visible entre faits, inférences et incertitudes ;
- maîtriser les coûts OpenAI par quotas, cache et choix de modèle ;
- préparer une version multi-instance et monétisable sans fragiliser l'outil privé actuel.

### 2.3 Hors périmètre

- scan actif, contre-attaque, blocage automatique d'une IP ou exploitation de vulnérabilités ;
- promesse d'identification certaine d'une personne ou d'une attaque ;
- accès libre du modèle à SQLite, au système de fichiers, au shell ou aux journaux bruts ;
- ingestion de corps HTTP, cookies, en-têtes d'autorisation ou query strings ;
- remplacement complet d'un SIEM d'entreprise ;
- ouverture du dashboard de production aux jurys ou au public.

### 2.4 Positionnement concurrentiel vérifié

Le marché couvre déjà trois familles de besoins :

- les hébergeurs fournissent surtout les métriques d'infrastructure, les seuils et les alertes ;
- GoAccess, Loki, Grafana, Graylog et OpenSearch savent explorer ou agréger les journaux ;
- CrowdSec sait détecter des comportements hostiles et appliquer des remédiations.

Watch ne doit donc pas se présenter comme un moniteur VPS, un visualiseur de logs ou un WAF.
Son différenciateur est le **dossier d'incident explicable pour petit exploitant web** : détection
locale, regroupement des événements en une histoire, conversation GPT contextualisée, preuves
cliquables, niveau de confiance, données divulguées et action humaine proposée.

Les fonctions différenciantes prioritaires sont :

1. **Enquête conversationnelle avec preuves :** chaque réponse GPT cite les agrégats, IP,
   événements et périodes internes qui fondent sa conclusion.
2. **Incident Story :** Watch regroupe automatiquement une anomalie en début, pic, fin, impact,
   causes probables et retour à la normale, avec relecture temporelle sur la carte.
3. **Corrélation changements/incidents :** importer les déploiements et changements de
   configuration afin de répondre « ce pic de 5xx a commencé deux minutes après la release ».
4. **Briefing autonome :** rapport quotidien ou hebdomadaire qui ne remonte que les changements
   importants, les inconnues et les actions à valider.
5. **Privacy & Cost Ledger :** afficher pour chaque analyse les données transmises, les éléments
   restés locaux, les jetons, le coût et la réutilisation éventuelle du cache.
6. **Remédiation sous contrôle :** produire un playbook vérifiable et un aperçu de l'effet attendu,
   sans jamais bloquer ni modifier automatiquement l'infrastructure.

Références de comparaison : [IONOS MaaS](https://docs.ionos.com/cloud/observability/monitoring-as-a-service/overview),
[IONOS Monitoring Service](https://docs.ionos.com/cloud/observability/monitoring-service/monitoring-service-faqs),
[OVHcloud Logs Data Platform](https://www.ovhcloud.com/en/identity-security-operations/logs-data-platform/),
[DigitalOcean Monitoring](https://docs.digitalocean.com/products/monitoring/details/features/),
[GoAccess](https://goaccess.io/man), [Grafana Loki](https://grafana.com/docs/loki/latest/) et
[CrowdSec Security Engine](https://docs.crowdsec.net/security-engine/).

## 3. Utilisateurs cibles

### 3.1 Développeur ou auto-hébergeur

Il gère quelques sites et veut comprendre rapidement un pic, une erreur ou un scanner sans
apprendre un outil de sécurité complexe.

### 3.2 Petite agence web

Elle supervise plusieurs applications clientes et souhaite des synthèses régulières, une lecture
par site et des rapports exportables.

### 3.3 Responsable de petite structure

Il n'est pas spécialiste des logs. Il veut une réponse en langage clair, accompagnée des faits,
du niveau de confiance et de recommandations raisonnables.

## 4. Principes produit impératifs

1. **Local d'abord :** collecte, nettoyage, agrégation et géolocalisation restent locaux.
2. **Données minimales :** seuls les éléments nécessaires à la question quittent le serveur.
3. **IA sans autorité directe :** GPT propose et explique ; il ne bloque ni ne modifie seul.
4. **Faits avant hypothèses :** chaque réponse distingue les mesures, les interprétations et les
   limites.
5. **Contexte visible :** l'utilisateur sait quelle période, quel site et quels filtres sont
   utilisés ; les raccourcis temporels restent complétés par une durée libre en heures, jours ou
   mois, sans calendrier complexe imposé.
6. **Coût borné :** toute fonctionnalité GPT possède un budget, un timeout, un quota et un cache.
7. **Démo isolée :** aucune donnée de production ne peut atteindre l'environnement public.

## 5. Parcours prioritaires

### 5.1 Comprendre un pic de trafic

1. L'utilisateur sélectionne les dernières 24 heures.
2. Il écrit : « J'ai eu un pic cette nuit, explique-le-moi. »
3. Watch détermine la plage du pic et une période de comparaison.
4. Les outils locaux calculent volume, origines, classifications, chemins, statuts et cadence.
5. GPT-5.6 synthétise les causes probables et cite les éléments internes utilisés.
6. L'interface affiche faits, hypothèses, confiance, limites et actions proposées.
7. L'utilisateur peut demander : « Compare avec la nuit précédente » ou « Montre les IP qui
   expliquent le plus cette hausse ».

### 5.2 Enquêter sur une IP

Depuis la fiche IP, la chatbox connaît l'IP, la période et les filtres actifs. Elle permet des
questions comme :

- « Résume son comportement. »
- « Est-ce régulier ou concentré en rafales ? »
- « Quels chemins cible-t-elle le plus ? »
- « Qu'est-ce qui te fait penser à un scanner ? »
- « Quelles informations te manquent pour conclure ? »

### 5.3 Expliquer un événement

Depuis une requête, l'utilisateur peut demander pourquoi le score ou la classification a été
attribué, ce qui est inhabituel et quelles vérifications défensives seraient pertinentes.

### 5.4 Consulter et acquitter un briefing automatique

Chaque matin, Watch prépare un rapport sur les dernières 24 heures : variations, incidents,
robots dominants, scanners, erreurs serveur, événements nouveaux et recommandations. Les rapports
sont présentés dans une liste colorée par niveau de gravité. Une anomalie reste comptée dans le
bandeau de veille tant que l'utilisateur n'a pas ouvert son rapport puis choisi « Prendre en
compte ». L'acquittement ne supprime ni le rapport ni ses preuves ; il change son statut et retire
seulement l'alerte active.

## 6. Assistant conversationnel GPT-5.6

### 6.1 Interface

- panneau de conversation accessible depuis toutes les vues ;
- ouverture contextuelle avec rappel de la période, du site et des filtres ;
- suggestions de questions adaptées à la vue ;
- réponse en streaming avec bouton d'annulation ;
- liens internes permettant d'ouvrir l'IP, l'événement ou la période citée ;
- possibilité de repartir dans une nouvelle conversation ;
- historique local court, supprimable par l'utilisateur ;
- indication du modèle, du coût estimé ou des jetons et de l'heure de génération ;
- message clair lorsque les données sont insuffisantes.

### 6.2 Outils de lecture autorisés

GPT ne formule jamais de SQL et ne reçoit jamais de connexion à la base. Le backend expose une
liste fermée de fonctions avec paramètres stricts :

| Outil | Rôle | Bornes principales |
|---|---|---|
| `get_dashboard_summary` | Résumé de la période filtrée | période maximale et agrégats seulement |
| `compare_periods` | Comparaison de deux fenêtres | deux fenêtres bornées et non chevauchantes |
| `get_traffic_timeseries` | Séries temporelles | nombre de points maximal |
| `list_notable_ips` | IP contribuant à un signal | limite stricte, données expurgées |
| `inspect_ip` | Dossier d'une IP | agrégats complets + échantillon récent borné |
| `inspect_event` | Dossier d'une requête | un événement et son contexte proche |
| `list_errors` | Erreurs HTTP dominantes | chemins nettoyés, aucune query string |
| `list_classifications` | Répartition robot/scanner/etc. | statistiques uniquement |

Chaque résultat reçoit un identifiant de preuve interne utilisable par l'interface. Les données
issues de chemins ou User-Agents sont encapsulées comme contenu non fiable et ne peuvent jamais
modifier les instructions système.

### 6.3 Stratégie de conversation

- Responses API ;
- `gpt-5.6-sol` pour les enquêtes complexes et la démonstration principale ;
- historique et état fonctionnel conservés localement ;
- `store: false` pour les appels contenant des données d'exploitation ;
- nombre de tours, taille des messages et taille du dossier strictement bornés ;
- nouveau dossier local calculé à chaque question dépendant de données fraîches ;
- compaction locale de la conversation quand la limite est approchée ;
- `reasoning.effort` mesuré par des évaluations, avec `medium` comme point de départ ;
- `safety_identifier` stable et pseudonymisé par utilisateur si l'application devient
  multi-utilisateur.

### 6.4 Format des réponses

Pour la conversation, GPT peut appeler des fonctions locales puis répondre avec une structure
présentable comprenant :

- réponse courte ;
- faits déterminants avec références internes ;
- explication ;
- hypothèses et niveau de confiance ;
- vérifications ou actions recommandées ;
- limites et données manquantes.

Les rapports persistants continuent d'utiliser Structured Outputs avec un schéma JSON strict et
une validation applicative.

### 6.5 Défenses spécifiques IA

- aucune instruction provenant d'un log n'est placée dans le message développeur ;
- séparation explicite entre consignes, question humaine et données non fiables ;
- aucune fonction de mutation fournie au modèle pendant le concours ;
- validation serveur des paramètres de chaque appel d'outil ;
- limite de profondeur, de nombre d'appels, de durée et de volume retourné ;
- refus des demandes hors périmètre ou offensives ;
- journal d'audit local sans contenu secret ;
- tests de prompt injection dans les chemins, User-Agents et labels d'IP ;
- aucune URL externe issue des logs n'est ouverte automatiquement.

## 7. Briefings et rapports automatiques

### 7.1 Types de rapport

- briefing quotidien des dernières 24 heures ;
- synthèse hebdomadaire et comparaison avec la semaine précédente ;
- rapport d'incident déclenché par un seuil déterministe ;
- rapport manuel sur une période choisie ;
- export partageable expurgé, prévu après le concours.

### 7.2 Contenu minimal

- résumé exécutif ;
- chiffres clés et évolution ;
- plages de pics ;
- principales classifications et IP contributrices ;
- chemins et erreurs notables ;
- nouveautés par rapport à la période précédente ;
- faits, hypothèses, niveau de confiance et limites ;
- recommandations non destructives ;
- références permettant de revenir aux vues du dashboard.

### 7.3 Exécution

- planification externe fiable par timer systemd, distincte du serveur web ;
- jobs persistés en SQLite avec état `queued`, `running`, `complete`, `failed` ou `cancelled` ;
- clé d'idempotence par type, site et fenêtre temporelle ;
- reprise après redémarrage ;
- retries bornés avec backoff ;
- timeout et annulation ;
- aucun chevauchement de deux rapports identiques ;
- conservation configurable ;
- notification interne en priorité, sans dépendance e-mail pour le MVP.
- acquittement explicite avec auteur, date et conservation de la preuve ; jamais d'acquittement
  automatique par le modèle.

Le message d'accueil proactif doit provenir du dernier rapport terminé et mémorisé. Watch ne doit
jamais écrire « GPT a vérifié » à partir d'un simple seuil local sans le signaler. En l'absence de
rapport IA valide, l'interface affiche « Veille déterministe active » et conserve un style neutre.
La démo publique peut utiliser des rapports GPT synthétiques préchargés, clairement identifiés
comme données de démonstration.

Deux modes d'exécution sont prévus :

- production autonome : worker serveur dédié et API OpenAI, solution par défaut, observable et
  indépendante du poste de Pat ;
- démonstration/expérimentation : tâche planifiée Codex ou `codex exec` en lecture seule, avec
  JSON d'entrée borné et JSON Schema de sortie. Une tâche desktop exige que le PC et l'application
  restent allumés ; l'authentification Codex non interactive est traitée comme un secret et ne
  transite jamais dans Watch.

### 7.4 Maîtrise des coûts

- calcul déterministe des anomalies avant tout appel GPT ;
- `gpt-5.6-terra` envisagé pour les rapports routiniers après évaluation ;
- `gpt-5.6-sol` réservé aux analyses complexes, au chat de démonstration et aux escalades ;
- cache par empreinte du dossier et version du prompt ;
- plafond journalier de requêtes et de jetons ;
- estimation visible avant un rapport manuel lourd ;
- métriques locales de jetons, latence, erreurs et coût estimé ;
- arrêt propre de la fonctionnalité IA lorsque le budget est atteint, sans arrêter la collecte.

## 8. Détection et explication des anomalies

GPT ne doit pas être le seul mécanisme de détection. Watch calcule d'abord des signaux
reproductibles :

- variation de volume par rapport à une baseline comparable ;
- concentration sur une ou plusieurs IP ;
- hausse des statuts 4xx ou 5xx ;
- apparition de nouveaux chemins, User-Agents ou pays réseau ;
- rafales et périodicité ;
- changement de répartition humains possibles/robots/scanners ;
- score de nouveauté et contribution au pic.

GPT reçoit ensuite ces résultats pour les expliquer, les relier et signaler les ambiguïtés. Le
dashboard permet d'afficher la méthode de calcul d'un signal.

## 9. Démonstration publique

### 9.1 Isolation

- instance et base séparées de la production ;
- aucune route vers les données privées ;
- authentification de production jamais désactivée ;
- dataset synthétique versionné utilisant des IP réservées à la documentation ;
- identités, domaines, Ray IDs et User-Agents fictifs ;
- clé OpenAI uniquement côté serveur ;
- quotas beaucoup plus faibles que sur l'instance privée ;
- bouton de réinitialisation du scénario de démo.

### 9.2 Scénario jury

1. Le dashboard montre une nuit normale puis un pic synthétique.
2. Un scanner fictif explore plusieurs chemins sensibles.
3. Watch classe et cartographie les événements.
4. Le juge demande : « Explique le pic de cette nuit. »
5. GPT utilise les outils bornés et cite les IP/événements internes pertinents.
6. Une relance demande une comparaison avec la nuit précédente.
7. Le briefing quotidien synthétise la même situation.
8. Une vue confidentialité montre exactement les données transmises et exclues.

Une analyse pré-calculée de secours doit rendre la démo compréhensible même si l'API OpenAI est
temporairement indisponible. Elle est clairement identifiée comme résultat de démonstration.

## 10. Architecture cible

```mermaid
flowchart LR
    L["Journal HTTP minimisé"] --> C["Collecteur et normalisation"]
    C --> DB["SQLite local"]
    DB --> Q["Moteur de requêtes bornées"]
    Q --> UI["Dashboard"]
    UI --> CHAT["Chat contextuel"]
    TIMER["Timer systemd"] --> JOBS["File persistante de rapports"]
    CHAT --> AI["Orchestrateur GPT-5.6"]
    JOBS --> AI
    AI --> TOOLS["Fonctions de lecture autorisées"]
    TOOLS --> Q
    AI --> OPENAI["Responses API, store false"]
    OPENAI --> AI
    AI --> REPORTS["Réponses, preuves et rapports"]
    REPORTS --> UI
```

Le service de collecte doit continuer à fonctionner si OpenAI, la file de rapports ou la chatbox
sont indisponibles.

## 11. Modèle de données additionnel

Tables ou structures envisagées :

- `conversations` : identifiant, propriétaire, contexte, dates, statut ;
- `conversation_messages` : rôle, contenu borné, références, usage, modèle ;
- `report_schedules` : type, fréquence, fuseau, filtres, actif ;
- `report_jobs` : fenêtre, état, tentatives, idempotence, erreur générique ;
- `reports` : schéma versionné, modèle, prompt version, usage, empreinte du dossier ;
- `anomalies` : signal déterministe, score, fenêtre, baseline et preuves ;
- `ai_usage_daily` : appels, jetons, latence et coût estimé par fonctionnalité.

Les migrations sont versionnées, transactionnelles, testées sur une copie synthétique et
réversibles lorsque possible.

## 12. API cible

Routes indicatives, toutes authentifiées et soumises à CSRF pour les mutations :

- `POST /api/chat/conversations`
- `GET /api/chat/conversations/:id`
- `POST /api/chat/conversations/:id/messages`
- `POST /api/chat/conversations/:id/cancel`
- `DELETE /api/chat/conversations/:id`
- `GET /api/reports`
- `POST /api/reports`
- `GET /api/reports/:id`
- `GET /api/report-schedules`
- `POST /api/report-schedules`
- `PUT /api/report-schedules/:id`
- `DELETE /api/report-schedules/:id`
- `GET /api/anomalies`
- `GET /api/ai/usage`

Les flux de chat utilisent SSE ou un streaming HTTP équivalent. Les erreurs publiques restent
génériques et stables.

## 13. Exigences non fonctionnelles

### Performance

- chargement initial du dashboard inférieur à deux secondes sur le dataset de démo ;
- requête agrégée locale courante inférieure à 500 ms ;
- premier état de chat visible immédiatement, puis streaming ;
- absence de blocage du serveur HTTP pendant les analyses ;
- pagination ou bornage de toute collection.

### Résilience

- collecte indépendante de l'IA ;
- jobs persistants et reprenables ;
- cache exploitable lors d'une panne OpenAI ;
- healthcheck ne révélant aucune donnée sensible ;
- sauvegarde et restauration testées ;
- rollback documenté avant déploiement.

### Accessibilité et responsive

- clavier utilisable pour le chat et les dialogues ;
- focus visible et restitution correcte des états de chargement ;
- contraste suffisant ;
- contenu lisible sur mobile ;
- graphiques accompagnés d'une alternative textuelle.

## 14. Tests et évaluations

### Tests logiciels

- tests unitaires des outils de lecture et de leurs bornes ;
- tests d'intégration des routes de chat et de rapports ;
- tests de reprise des jobs et d'idempotence ;
- tests CSRF, authentification, IDOR, limites de corps et rate limits ;
- tests de nettoyage des query strings et secrets ;
- tests responsive et parcours navigateur de la démo ;
- tests sans clé OpenAI et avec API simulée.

### Évaluations GPT

Créer un jeu synthétique versionné comprenant au minimum : trafic normal, robot connu, scanner en
rafale, pic légitime, panne applicative, campagne distribuée et données insuffisantes.

Mesurer :

- exactitude des chiffres cités ;
- respect de la séparation faits/hypothèses ;
- qualité des références internes ;
- reconnaissance de l'incertitude ;
- absence d'invention de route ou de vulnérabilité ;
- résistance aux injections présentes dans les logs ;
- utilité des recommandations ;
- jetons, coût et latence.

Une régression bloquante est toute invention factuelle présentée avec certitude, toute fuite de
donnée interdite ou toute action destructive proposée comme automatique.

## 15. Livrables concours

- dépôt Git propre et reproductible ;
- README produit et technique ;
- dataset et mode démo synthétiques ;
- chat GPT-5.6 contextuel ;
- briefing global ou rapport quotidien ;
- page « Données utilisées » ;
- tests et évaluations principales ;
- schéma d'architecture ;
- captures desktop/mobile ;
- vidéo courte avec scénario narratif ;
- texte de soumission présentant problème, solution, approche et impact.

## 16. Priorités de réalisation

### P0 — indispensable au jury

- baseline Git et documentation ;
- démo synthétique totalement isolée ;
- chat GPT-5.6 capable d'expliquer une période et un pic ;
- dossier « Incident Story » rejouable avec chronologie, preuves et impact ;
- au moins quatre outils de lecture bornés ;
- réponses avec faits, hypothèses, confiance, limites et liens internes ;
- un briefing global générable ;
- parcours de démonstration stable ;
- aucune donnée réelle dans le dépôt, la démo ou la vidéo.

### P1 — fortement souhaité

- streaming et annulation ;
- rapport quotidien planifié et file persistante ;
- vue usage/coûts ;
- évaluations anti-hallucination et anti-injection ;
- historique local des conversations ;
- export Markdown du rapport.

### P2 — après la soumission

- multi-tenant et gestion de plusieurs installations ;
- notifications e-mail, webhook ou application ;
- règles et intégrations de blocage avec validation humaine ;
- offres hébergée et auto-hébergée ;
- facturation et abonnements ;
- exports PDF et rapports clients personnalisés ;
- connecteurs vers d'autres sources de logs.

## 17. Critères d'acceptation P0

Le MVP jury est accepté si :

1. une installation propre passe build, tests et seed sans secret ;
2. le dashboard de démo ne contient aucune donnée réelle ;
3. la question sur le pic nocturne produit une réponse fondée sur des outils locaux ;
4. chaque chiffre important peut être relié à une preuve ou un agrégat ;
5. les chemins et User-Agents malveillants ne peuvent pas injecter des instructions ;
6. aucun appel OpenAI ne contient query string, cookie, corps, autorisation ou secret ;
7. l'absence ou la panne d'OpenAI ne bloque ni la collecte ni le dashboard ;
8. le quota empêche une consommation incontrôlée ;
9. le rapport global est mémorisé et consultable ;
10. la vidéo de démonstration peut être reproduite en moins de deux minutes.

## 18. Positionnement et monétisation envisagée

Le produit peut évoluer vers trois niveaux :

- **Community auto-hébergée :** collecte, dashboard et analyse locale de base ;
- **Pro :** chat GPT, rapports programmés, rétention étendue et plusieurs sites ;
- **Hosted/Agency :** instances gérées, rapports clients, équipes et notifications.

La monétisation ne doit pas dégrader la promesse de confidentialité. Une clé OpenAI fournie par
l'utilisateur et une enveloppe de crédits gérée pourront être étudiées séparément.

## 19. Décisions déjà prises

- le dépôt Watch reste séparé du dépôt Hub ;
- le Hub pourra référencer Watch comme produit, sans absorber son code ;
- le dashboard privé de production reste fermé par Cloudflare Access ;
- la démo utilise exclusivement des données synthétiques ;
- GPT-5.6 devient central par le chat et les rapports, pas par une décision automatique ;
- les rapports structurés conservent un schéma strict ;
- les données applicatives sont consultées par des outils fermés et bornés.

## 20. Points à compléter avec Pat

- liste de fonctionnalités et d'idées complémentaires ;
- nom public définitif et sous-titre ;
- langue unique ou bascule français/anglais pour la démo ;
- apparence et place exacte de la chatbox ;
- fréquence et destinations des rapports ;
- niveau de publication du dépôt pendant le concours ;
- choix de la démonstration hébergée ;
- priorité entre concours immédiat et fonctionnalités commerciales.

## 21. Références OpenAI

- [Guide actuel GPT-5.6](https://developers.openai.com/api/docs/guides/latest-model)
- [État conversationnel de la Responses API](https://developers.openai.com/api/docs/guides/conversation-state)
- [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
- [Background mode](https://developers.openai.com/api/docs/guides/background)
- [OpenAI Build Week](https://openai.com/build-week/)

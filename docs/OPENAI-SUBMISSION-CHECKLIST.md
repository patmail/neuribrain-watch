# WATCH — reste à faire avant présentation et soumission OpenAI

Dernière vérification : 21 juillet 2026. Ce document est la source unique pour la livraison.

## État honnête du produit

### Démontrable ce soir

- dashboard WATCH Center et six vues métier cohérentes ;
- navigation en trois niveaux jusqu’aux preuves et événements ;
- données synthétiques isolées, injectées uniquement par les scripts de démonstration ;
- collecte, calculs, SQLite et interface utilisables sans le producteur synthétique ;
- rapports GPT préchargés et scénarios d’incident reproductibles ;
- analyses ponctuelles de requête ou d’IP par l’API OpenAI, avec cache ;
- confirmation explicite avant toute nouvelle analyse susceptible d’être facturée ;
- clé API conservée exclusivement côté serveur ;
- prévisualisation du circuit de remédiation avec approbation, contrôles et rollback ;
- 76 tests automatisés réussis.

### À ne pas présenter comme déjà opérationnel

- la question libre du bandeau GPT est encore une prévisualisation ;
- la planification des rapports est encore une prévisualisation ;
- « Exécuter ces actions » simule le circuit d’approbation, sans modifier un VPS ;
- Codex n’est pas encore connecté au serveur WATCH ;
- l’installeur tout-en-un est validé sur Ubuntu 24.04 avec Nginx et Apache 2.4 ;
- il n’existe pas encore d’écran de gestion des budgets, quotas ou rotation de clé API.

## P0 — à terminer avant l’envoi à OpenAI

- [x] Conserver la démo publique entièrement synthétique et sans secret.
- [x] Séparer le producteur synthétique du runtime de production.
- [x] Confirmer les frais avant une analyse de requête ou d’IP.
- [x] Exiger aussi cette confirmation côté serveur, pas seulement dans le navigateur.
- [x] Ne jamais renvoyer la clé API dans `/api/session` ou dans le HTML.
- [x] Faire passer la suite automatisée complète.
- [x] Faire un smoke test desktop du WATCH Center et des rapports publics.
- [x] Faire un smoke test mobile du WATCH Center (390 × 844).
- [x] Vérifier qu’aucune erreur JavaScript n’apparaît pendant le scénario public contrôlé.
- [x] Vérifier que le lien public s’ouvre sans authentification et passe en mode démonstration.
- [x] Déployer la version applicative finale sur la démo publique avec rollback identifié.
- [x] Rejouer le scénario public après déploiement et comparer au test local.
- [x] Créer la capture desktop finale et une capture de la confirmation de coût (rendu local validé).
- [ ] Enregistrer une vidéo de moins de deux minutes.
- [x] Préparer le texte de soumission, le titre, le résumé et le lien du dépôt ou de la démo.
- [x] Vérifier les secrets et fichiers temporaires, publier le dépôt et créer le tag `v0.19.0`.

Fiche prête à copier : [`OPENAI-BUILD-WEEK-SUBMISSION.md`](OPENAI-BUILD-WEEK-SUBMISSION.md).
Restent volontairement manuels : l’enregistrement/chargement de la vidéo YouTube publique, la
récupération du Session ID via `/feedback`, puis la validation finale du formulaire Devpost.

## Scénario jury conseillé — moins de deux minutes

1. Ouvrir WATCH Center : une seule vue donne l’état live et les incidents non acquittés.
2. Cliquer sur un indicateur rouge : passer du signal à la cause puis aux preuves.
3. Ouvrir **Rapports** : montrer le diagnostic GPT, les faits, l’impact et la recommandation.
4. Cliquer sur **Exécuter ces actions** : expliquer l’approbation humaine, la vérification et le rollback, en précisant qu’il s’agit encore d’une prévisualisation sécurisée.
5. Ouvrir une fiche IP : montrer l’analyse mémorisée et la confirmation de coût avant actualisation.
6. Conclure : « WATCH transforme les logs bruts d’un petit VPS en incidents compréhensibles et actionnables, sans envoyer les journaux complets dans le cloud. »

Captures préparées :

- [`assets/watch-center-openai-desktop-2026-07-21.png`](assets/watch-center-openai-desktop-2026-07-21.png)
- [`assets/watch-analysis-cost-confirmation-2026-07-21.png`](assets/watch-analysis-cost-confirmation-2026-07-21.png)

## Architecture IA retenue

WATCH sépare deux usages afin que les coûts, les permissions et les risques restent lisibles.

### 1. Analyses ponctuelles — API OpenAI

Flux : navigateur → serveur WATCH sur le VPS → API OpenAI → cache SQLite → navigateur.

- la clé `OPENAI_API_KEY` est fournie à l’installation et stockée dans un fichier d’environnement root hors du dépôt ;
- le navigateur reçoit seulement `configured: true/false` et le nom du modèle ;
- une consultation du cache ne déclenche pas de frais ;
- une nouvelle analyse ou une actualisation exige une confirmation explicite ;
- le serveur exige `cost_confirmation: true`, journalise l’usage et refusera à terme les appels hors budget ;
- seules des données bornées et expurgées sont envoyées : pas de cookie, corps, autorisation, secret ou paramètres d’URL.

### 2. Rapports et remédiation — agent Codex local optionnel

Architecture cible recommandée : un worker `neuribrain-watch-agent` installé sur le même VPS et piloté côté serveur avec le Codex SDK. Il lit une file de travaux SQLite et communique avec WATCH par socket Unix ou interface loopback ; aucun service Codex n’est exposé publiquement.

Parcours de connexion envisagé :

1. l’administrateur ouvre **Configuration → Agent Codex** ;
2. WATCH affiche la commande `watch codex connect` à exécuter en SSH ;
3. la commande lance l’authentification Codex par appareil (`codex login --device-auth`) ou accepte un mécanisme d’entreprise compatible ;
4. les identifiants restent dans un répertoire privé appartenant au compte de service WATCH ;
5. WATCH exécute un test de santé et affiche **Connecté**, les capacités autorisées et la dernière activité ;
6. les rapports peuvent ensuite être planifiés ; toute remédiation reste soumise à une approbation humaine, une sauvegarde, une liste de commandes, une vérification et un rollback.

Pour les automatisations serveur, l’intégration doit utiliser le Codex SDK. Le serveur d’application Codex ne doit pas être ouvert sur Internet ; si un transport non local devenait nécessaire, il faudrait ajouter TLS et une authentification dédiée.

Références officielles :

- [Authentification Codex](https://learn.chatgpt.com/docs/auth.md)
- [Codex SDK](https://learn.chatgpt.com/docs/codex-sdk.md)
- [Codex app server](https://learn.chatgpt.com/docs/app-server.md)

## P1 — produit installable après la soumission

- [x] Finaliser le précontrôle : distribution, architecture, systemd, Node, SQLite, disque, RAM, ports et droits.
- [x] Détecter Nginx ou Apache et proposer un adaptateur sans remplacer leurs journaux existants.
- [x] Livrer installation, mise à jour, sauvegarde, rollback et désinstallation conservatrice.
- [ ] Ajouter l’écran **Configuration IA** : statut de clé, test, remplacement, modèle, budget et limites, sans jamais réafficher la clé.
- [ ] Ajouter un plafond quotidien de requêtes et de jetons, un audit d’usage et un coupe-circuit.
- [ ] Implémenter le worker de rapports persistant avec reprises, timeouts et idempotence.
- [ ] Implémenter la connexion Codex locale et ses diagnostics.
- [ ] Définir un bac à sable en lecture seule pour les rapports.
- [ ] Pour les remédiations, imposer un périmètre, une sauvegarde, une approbation et un rollback testés.
- [ ] Ajouter authentification, rétention, sauvegardes SQLite et restauration documentée.
- [x] Valider l’installeur dans une VM Ubuntu 24.04 avec Nginx puis Apache 2.4.

## Critère de livraison

La démo est prête à être envoyée uniquement lorsque toutes les cases P0 restantes sont cochées, que le commit affiché publiquement est identifié, et que le scénario complet fonctionne dans une fenêtre privée sans dépendre du poste de développement.

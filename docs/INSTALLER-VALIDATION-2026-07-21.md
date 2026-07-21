# Validation de l’installeur WATCH — 21 juillet 2026

## Environnement

- VirtualBox 7.2.12 et Vagrant 2.4.9 ;
- Ubuntu Server 24.04.3 LTS ;
- 2 vCPU, 2 Gio de RAM et disque dynamique d’environ 31 Gio ;
- scénarios propres Nginx et Apache exécutés séparément.

## Parcours Nginx

Le précontrôle a produit 15 contrôles `OK`, 3 avertissements d’adaptation automatique et aucun
blocage. L’installeur a configuré Node.js, Nginx, le connecteur JSON, SQLite et le service systemd
renforcé. Une requête web réelle a fait progresser la base de 4 à 5 événements. La syntaxe Nginx,
le service, `/health`, l’intégrité SQLite et le dashboard ont été validés.

## Parcours Apache

Un Ubuntu propre disposant déjà d’Apache 2.4.58 a été utilisé. WATCH a détecté Apache sans installer
Nginx, ajouté son `CustomLog` après sauvegarde de la configuration et conservé un
`apache2ctl configtest` valide. Une requête réelle sur `/index.html` a fait progresser SQLite de
0 à 1 événement et l’événement a été visible dans l’API WATCH.

## Authentification locale v0.19.0

Les deux serveurs ont validé le même parcours complet : interface statique accessible, API métier
anonyme refusée en `401`, création console d’un code temporaire, appairage HTTPS, session reconnue,
accès au dashboard, liste des appareils, révocation globale, puis ancienne session refusée en `401`.
Le code est à usage unique, expire et n’est jamais enregistré en clair dans SQLite.

## Sécurité et séparation de la démonstration

- backend limité à `127.0.0.1:3205` et dashboard publié par le serveur web en HTTPS ;
- environnement `root:root` mode `0600` ;
- données `neuribrain-watch:neuribrain-watch-logs` mode `0750` ;
- journal dédié mode `0640` ;
- release limitée aux scripts d’import, reclassification, géographie et gestion des accès ;
- absence de seed, producteur, scénario, base ou commande de simulation dans la release installée.

## Rollback et désinstallation

Les échecs rencontrés pendant la mise au point ont déclenché le rollback et restauré les
configurations Nginx ou Apache. La désinstallation retire service, publication et connecteur sans
purger implicitement les données SQLite.

## Vérifications applicatives finales

- 76 tests Node réussis ;
- build des assets réussi ;
- audit des dépendances de production : 0 vulnérabilité ;
- syntaxe Bash contrôlée sous Ubuntu ;
- intégrité SQLite `ok` ;
- `/health`, appairage, session, dashboard et révocation validés ;
- collecte réelle validée sur Nginx et Apache ;
- empreinte de ressources documentée dans `RESOURCE-FOOTPRINT.md`.

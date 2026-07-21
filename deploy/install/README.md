# Installation tout-en-un de Neuribrain WATCH

## Parcours recommandé

```bash
sudo ./preflight.sh
sudo ./install.sh
```

Le précontrôle ne modifie rien. Il vérifie la distribution, `systemd`, l'architecture, la mémoire,
le disque, APT, les sources, Node.js, le réseau, le serveur web, le port loopback et une éventuelle
installation existante. Son code retour est `0` lorsque l'installation peut continuer et `2`
lorsqu'au moins un point est bloquant.

L'installeur réaffiche ce rapport, présente un plan complet puis demande une seule autorisation.
L'option `--yes` vaut acceptation globale et ne doit être utilisée qu'après lecture du précontrôle.
Il n'existe volontairement aucune confirmation paquet par paquet.

## Compatibilité actuelle

- Ubuntu 22.04 ou 24.04 et Debian 12 ou supérieur ;
- x86-64 ou ARM64 ;
- `systemd` et APT ;
- minimum 512 Mio de RAM, 1 Gio recommandé ;
- minimum 2 Gio libres, 4 Gio recommandés ;
- Nginx ou Apache 2.4 ;
- accès HTTPS sortant vers `nodejs.org` et `registry.npmjs.org`.

En mode `auto`, le serveur actif existant est conservé. Si aucun des deux n'est présent, l'installation
interactive propose Nginx (recommandé) ou Apache. Avec `--yes`, Nginx est choisi par défaut. Lorsque les deux coexistent sans service actif unique, le précontrôle
bloque et demande `--web-server nginx` ou `--web-server apache` afin de ne pas modifier le mauvais
serveur. `--web-server none` installe WATCH sans collecte HTTP.

## Modifications effectuées

- dépendances APT : certificats, `curl`, `jq`, `sqlite3`, `tar`, `xz-utils`, `logrotate`, `iproute2`
  et `openssl`
  et le serveur web sélectionné ;
- Node.js 24 officiel dans `/usr/local/lib`, après vérification SHA-256, seulement si nécessaire ;
- compte système `neuribrain-watch` et groupe de journalisation dédié ;
- releases immuables sous `/opt/neuribrain/apps/watch-<version>-<date>` ;
- lien actif `/opt/neuribrain/apps/watch` ;
- données persistantes `/var/lib/neuribrain/watch` ;
- environnement root `0600` dans `/etc/neuribrain/watch.env` ;
- service renforcé `/etc/systemd/system/neuribrain-watch.service` ;
- journal JSON additif pour Nginx ou Apache et rotation quotidienne.
- reverse proxy HTTPS Nginx ou Apache sur le port `8443`, protégé par l'authentification applicative WATCH ;
- certificat initial auto-signé, à remplacer par un certificat public pour une exploitation Internet sans avertissement navigateur.

Le package de production ne contient aucun seed, producteur, scénario ou base synthétique. Les
données de démonstration restent exclusivement dans le dépôt de développement.

## Accès initial sécurisé

Le backend WATCH reste exclusivement sur `127.0.0.1:3205`. Nginx ou Apache publie uniquement
`https://ADRESSE-DU-VPS:8443/watch/` avec authentification obligatoire. L'installeur affiche le lien,
l'empreinte SHA-256 du certificat et un code d'appairage aléatoire une seule fois. Ce code expire après
15 minutes, cinq erreurs ou sa première utilisation. Seul un dérivé `scrypt` salé est conservé dans
SQLite. La session utilise un jeton aléatoire dont seul le hash SHA-256 est stocké côté serveur et un
cookie `Secure`, `HttpOnly`, `SameSite=Strict`. L'option « faire confiance à cet appareil » porte la
session à 30 jours ; sinon elle expire après 12 heures.

Les commandes d'administration sont exécutées depuis la console du VPS :

```bash
sudo neuribrain-watch-access pair
sudo neuribrain-watch-access status
sudo neuribrain-watch-access connect
sudo neuribrain-watch-access sessions
sudo neuribrain-watch-access revoke ID
sudo neuribrain-watch-access revoke-all
```

`status` affiche l'état du service, du collecteur et du serveur web, l'URL du dashboard et le
nombre d'appareils actifs. `connect` affiche ces mêmes informations puis génère un nouveau code
à usage unique pour autoriser un autre navigateur. Les sessions déjà ouvertes restent valides ;
seul un précédent code encore inutilisé est remplacé.

L'interface statique et l'état minimal d'appairage sont publics, mais toutes les données et mutations
répondent `401` sans session valide. Le certificat auto-signé protège le transport mais provoque un
avertissement navigateur : pour un domaine public, installez un certificat émis par une autorité de
confiance avant l'ouverture aux utilisateurs. Cloudflare et `cloudflared` ne sont ni requis ni installés.

## Mise à niveau et rollback

Rejouer `install.sh` crée une nouvelle release, sauvegarde le service, l'environnement et les
configurations web remplacées, conserve SQLite, change le lien actif puis redémarre explicitement
WATCH. Un échec de santé restaure la release et les configurations précédentes. Les sauvegardes
sont placées sous `/var/backups/neuribrain/watch-installer-<date>`.

## Désinstallation

```bash
sudo ./uninstall.sh
```

Le service et le connecteur sont retirés, mais SQLite, l'environnement, les releases historiques
et les sauvegardes sont conservés. `--purge-data` supprime explicitement la base et l'environnement ;
les paquets APT restent en place afin de ne pas retirer une dépendance utilisée par un autre outil.

## Limite Apache

Apache ne propose pas nativement l'équivalent exact de `escape=json` de Nginx pour toutes les
valeurs d'en-tête. Une ligne rendue invalide par un User-Agent contenant des caractères JSON
hostiles est rejetée par le collecteur, sans arrêter les autres événements. Aucune query string,
aucun cookie, corps ou en-tête d'autorisation n'est journalisé.

# Laboratoire VPS local de Neuribrain WATCH

Ce laboratoire sert à tester l'installation, la mise à jour, le rollback et la
désinstallation de WATCH sur des machines Linux jetables. Il ne doit jamais
utiliser de données de production.

## Logiciels préparés

Les téléchargements sont conservés hors de Git dans `.lab-cache/downloads/` :

| Fichier | SHA-256 vérifié |
|---|---|
| `ubuntu-24.04.4-live-server-amd64.iso` | `e907d92eeec9df64163a7e454cbc8d7755e8ddc7ed42f99dbc80c40f1a138433` |
| `VirtualBox-7.2.14-174565-Win.exe` | `5fb111f32a15763d519bf9ef23e0111153521f641cde7460e5b8e895ca27a1d2` |
| `vagrant_2.4.9_windows_amd64.msi` | `3bdd967927705872a70c7c98e0576afd5acd9dd73b527695f4d9dd75dd26cbe3` |

Les empreintes ont été comparées aux fichiers officiels de Canonical, Oracle
et HashiCorp le 21 juillet 2026.

## Préparation du poste Windows

1. Activer Intel Virtualization Technology (VT-x) dans le BIOS/UEFI.
2. Redémarrer Windows.
3. Installer VirtualBox avec les options standards. L'Extension Pack n'est pas
   nécessaire pour le laboratoire WATCH.
4. Installer Vagrant.
5. Redémarrer Windows si l'un des installateurs le demande.

Aucun installateur ne doit être lancé avant l'activation de la virtualisation.

## Profil des machines de test

- Ubuntu Server sans interface graphique ;
- 2 vCPU ;
- 2 Go de RAM ;
- disque dynamique de l'image Vagrant, avec environ 31 Go visibles dans la VM ;
- réseau NAT ;
- dashboard publié uniquement sur `127.0.0.1` via redirection de port ;
- aucune donnée ni clé de production.

L'ISO sert aux validations manuelles. Les scénarios automatisés utiliseront des
images Vagrant serveur recréables afin d'éviter une installation interactive à
chaque essai.

## Matrice initiale

1. Ubuntu 24.04 LTS avec Nginx ;
2. Ubuntu 24.04 LTS avec Apache ;
3. erreurs de permissions et journal absent ;
4. port applicatif déjà occupé ;
5. disque insuffisant ;
6. échec de validation Nginx/Apache et rollback ;
7. mise à jour et désinstallation.

Le `Vagrantfile` et les scripts de provisionnement seront ajoutés après
l'installation locale de VirtualBox et Vagrant, puis validés sur une première
machine jetable.

## État du poste de laboratoire

Vérifié le 21 juillet 2026 :

- virtualisation matérielle disponible et hyperviseur Windows actif ;
- VirtualBox 7.2.12 installé et fonctionnel ;
- Vagrant 2.4.9 installé ;
- Ubuntu 24.04 LTS utilisé via la box serveur `bento/ubuntu-24.04` ;
- ISO Ubuntu conservée uniquement pour les essais manuels.

## Utilisation avec Vagrant

Depuis `deploy/lab`, le profil par défaut est un Ubuntu Server minimal :

```powershell
vagrant up
vagrant ssh
vagrant status
vagrant halt
vagrant destroy -f
```

Pour tester un serveur web existant, détruire la VM courante puis choisir un
profil avant de la recréer :

```powershell
$env:WATCH_LAB_PROFILE = 'nginx'  # base, nginx ou apache
vagrant up
```

Le backend local 3205 est accessible uniquement pour le diagnostic sur
`http://127.0.0.1:13205`. Le dashboard HTTPS installé est publié sur
`https://127.0.0.1:18443/watch/`. Le partage automatique du workspace est désactivé :
les sources et secrets du poste ne sont donc pas montés dans la VM.

Le changement de profil exige `vagrant destroy -f`, car `.vagrant` décrit une
seule machine locale à la fois. Les trois profils ne doivent pas être lancés
simultanément sur ce poste.

### Premier démarrage après installation de VirtualBox

Après l'installation ou la mise à jour des pilotes VirtualBox, redémarrer
Windows avant le premier `vagrant up`. Sur un hôte utilisant l'hyperviseur
Windows, un pilote pas encore rechargé peut laisser Ubuntu bloqué très tôt au
démarrage, notamment pendant l'activation du second vCPU.

La box Vagrant reste en cache et la VM reste éteinte : après le redémarrage, un
simple `vagrant up` reprend le laboratoire sans télécharger à nouveau l'image.

## Baseline validée

La première VM `base` a été validée le 21 juillet 2026 avec Ubuntu 24.04.3 LTS,
2 vCPU, 2 Go de RAM, environ 25 Go libres, SSH actif et les utilitaires `curl`,
`jq` et `sqlite3`. Le système était dans l'état `running` sans service en échec.

Un snapshot VirtualBox géré par Vagrant a été enregistré sous le nom
`clean-base` :

```powershell
vagrant snapshot list
vagrant snapshot restore clean-base
```

Ce snapshot constitue le point de départ des essais d'installation WATCH. Il
est local au poste et n'entre pas dans Git.

## Test de l'installeur WATCH

Depuis `deploy/lab`, restaurer le socle propre, démarrer la VM puis transférer
une archive du workspace dans `/tmp`. Dans la VM, exécuter d'abord le
précontrôle seul puis l'installation avec `--yes`. Le port loopback 3205 de la
VM est redirigé vers `127.0.0.1:13205` sur le PC.

Les profils permettent de rejouer les trois situations prévues : `base`
(Nginx sera installé), `nginx` et `apache`. Le test doit confirmer le rapport
final, `/health`, l'intégrité SQLite, la syntaxe du serveur web et la présence
d'au moins un événement après une requête HTTP témoin.

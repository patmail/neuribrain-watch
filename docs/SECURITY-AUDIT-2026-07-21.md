# Audit de sécurité ciblé — 21 juillet 2026

## Surface exposée

- seul Nginx ou Apache écoute publiquement, en HTTPS sur le port configuré ;
- Node écoute exclusivement sur `127.0.0.1` ;
- l’interface statique est publique, mais toutes les données et actions API exigent une session locale valide ;
- le premier appareil est appairé avec un code console aléatoire à usage unique, valable 15 minutes et limité à 5 essais ;
- aucun mot de passe permanent n’est créé ou stocké.

## Appairage et sessions

- les codes sont conservés sous forme de hash `scrypt` salé et invalidés après utilisation ;
- générer un nouveau code invalide immédiatement le précédent ;
- les jetons de session comportent 256 bits aléatoires et seul leur hash SHA-256 est stocké dans SQLite ;
- cookie `__Host-watch_session` avec `Secure`, `HttpOnly`, `SameSite=Strict` et `Path=/` ;
- le cookie sécurisé ne peut pas être désactivé en environnement de production ;
- sessions de 12 heures ou 30 jours avec « mémoriser cet appareil » ;
- révocation d’un appareil ou de tous les appareils depuis la console ;
- jeton CSRF propre à chaque session pour les mutations et la déconnexion ;
- User-Agent borné et caractères de contrôle neutralisés avant stockage et affichage console.

## Routes et entrées

- méthodes explicites, routes API inconnues en `404`, méthodes refusées en `405` ;
- corps JSON bornés avant parsing, type de contenu imposé et schémas stricts ;
- mutations protégées par jeton CSRF et refus des requêtes navigateur cross-site ;
- IP validées par `net.isIP`, identifiants numériques bornés, tris et classifications sur listes blanches ;
- recherches et valeurs métier passent par des paramètres SQLite ;
- un test automatisé confirme que les entrées externes ne deviennent jamais du SQL ;
- chemins statiques résolus dans le répertoire public avec contrôle anti-traversée.

## Confidentialité et durcissement

- CSP, anti-framing, `nosniff`, politique de permissions et HSTS ;
- délais de headers/requête et nombre de requêtes par socket bornés dans Node ;
- limitation de débit Nginx, corps publics limités à 4 Kio et 5 essais maximum par code côté application ;
- service systemd sans privilèges, système de fichiers protégé et seul répertoire de données inscriptible ;
- aucune clé OpenAI, cookie, corps, query string ou autorisation dans le journal collecté.

## Limites honnêtes

La compatibilité validée couvre Ubuntu 24.04.3, Nginx 1.24 et Apache 2.4.58. Apache ne garantit pas
un échappement JSON aussi complet que `escape=json` de Nginx pour un User-Agent hostile : une ligne
invalide est rejetée sans arrêter la collecte. Un certificat auto-signé convient au premier accès et
au laboratoire, mais doit être remplacé par un certificat public avant une exposition Internet durable.

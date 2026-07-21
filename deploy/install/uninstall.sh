#!/usr/bin/env bash
set -Eeuo pipefail

ASSUME_YES=false
PURGE_DATA=false
DATA_DIR=/var/lib/neuribrain/watch
ENV_FILE=/etc/neuribrain/watch.env

while (($#)); do
  case "$1" in
    --yes|-y) ASSUME_YES=true; shift ;;
    --purge-data) PURGE_DATA=true; shift ;;
    --help|-h)
      printf 'Usage: sudo %s [--yes] [--purge-data]\n' "$0"
      exit 0
      ;;
    *) printf 'Option inconnue: %s\n' "$1" >&2; exit 2 ;;
  esac
done

if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
  printf 'Relancez avec sudo.\n' >&2
  exit 2
fi

printf '\nNeuribrain WATCH - désinstallation\n'
printf '  - arrêt et retrait du service WATCH;\n'
printf '  - retrait du connecteur Nginx ou Apache;\n'
printf '  - conservation des paquets système installés;\n'
if $PURGE_DATA; then
  printf '  - SUPPRESSION IRRÉVERSIBLE de %s et %s.\n' "$DATA_DIR" "$ENV_FILE"
else
  printf '  - conservation de %s et %s.\n' "$DATA_DIR" "$ENV_FILE"
fi

if ! $ASSUME_YES; then
  read -r -p 'Continuer ? [o/N] ' answer
  [[ "$answer" =~ ^[oOyY]([uUiIeEsS])?$ ]] || { printf 'Désinstallation annulée.\n'; exit 0; }
fi

systemctl disable --now neuribrain-watch.service >/dev/null 2>&1 || true
rm -f -- /etc/systemd/system/neuribrain-watch.service
systemctl daemon-reload
rm -f -- /opt/neuribrain/apps/watch

if [[ -f /etc/nginx/conf.d/neuribrain-watch-log.conf || -f /etc/nginx/conf.d/neuribrain-watch-dashboard.conf ]]; then
  rm -f -- /etc/nginx/conf.d/neuribrain-watch-log.conf /etc/nginx/conf.d/neuribrain-watch-dashboard.conf
  nginx -t
  systemctl reload nginx
fi

if [[ -f /etc/apache2/conf-available/neuribrain-watch-log.conf || -f /etc/apache2/conf-available/neuribrain-watch-dashboard.conf ]]; then
  for enabled_site in /etc/apache2/sites-enabled/*.conf; do
    [[ -e "$enabled_site" ]] || continue
    site="$(readlink -f "$enabled_site")"
    sed -i '\|IncludeOptional /etc/apache2/neuribrain-watch-vhost.conf|d' "$site"
  done
  a2disconf neuribrain-watch-log >/dev/null 2>&1 || true
  a2disconf neuribrain-watch-dashboard >/dev/null 2>&1 || true
  rm -f -- /etc/apache2/conf-available/neuribrain-watch-log.conf /etc/apache2/conf-available/neuribrain-watch-dashboard.conf /etc/apache2/neuribrain-watch-vhost.conf
  apache2ctl configtest
  systemctl reload apache2
fi

rm -f -- /etc/neuribrain/watch.htpasswd
rm -f -- /usr/local/sbin/neuribrain-watch-access
rm -f -- /etc/neuribrain/tls/watch.crt /etc/neuribrain/tls/watch.key

if $PURGE_DATA; then
  [[ "$DATA_DIR" == /var/lib/neuribrain/watch ]] || { printf 'Chemin de données inattendu.\n' >&2; exit 3; }
  rm -rf -- "$DATA_DIR"
  rm -f -- "$ENV_FILE"
fi

printf '\nDÉSINSTALLATION RÉUSSIE\n'
if $PURGE_DATA; then
  printf '  Données et configuration supprimées. Les anciennes releases et sauvegardes restent conservées.\n'
else
  printf '  Données et configuration conservées pour une réinstallation.\n'
fi

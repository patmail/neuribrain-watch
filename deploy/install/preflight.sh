#!/usr/bin/env bash
set -uo pipefail

WATCH_PORT=3205
DASHBOARD_PORT=8443
WEB_SERVER=auto
SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." 2>/dev/null && pwd || true)"
OK_COUNT=0
WARN_COUNT=0
BLOCK_COUNT=0

while (($#)); do
  case "$1" in
    --port) WATCH_PORT="${2:-}"; shift 2 ;;
    --dashboard-port) DASHBOARD_PORT="${2:-}"; shift 2 ;;
    --web-server) WEB_SERVER="${2:-}"; shift 2 ;;
    --source) SOURCE_DIR="${2:-}"; shift 2 ;;
    --help|-h)
      printf 'Usage: %s [--port 3205] [--dashboard-port 8443] [--web-server auto|nginx|apache|none] [--source DIR]\n' "$0"
      exit 0
      ;;
    *) printf 'Option inconnue: %s\n' "$1" >&2; exit 2 ;;
  esac
done

if [[ -t 1 && "${NO_COLOR:-}" == "" ]]; then
  GREEN=$'\033[32m'; YELLOW=$'\033[33m'; RED=$'\033[31m'; BOLD=$'\033[1m'; RESET=$'\033[0m'
else
  GREEN=''; YELLOW=''; RED=''; BOLD=''; RESET=''
fi

line() {
  local status="$1" label="$2" detail="$3"
  case "$status" in
    OK) ((OK_COUNT+=1)); printf '  %s[OK]%s        %-25s %s\n' "$GREEN" "$RESET" "$label" "$detail" ;;
    ATTENTION) ((WARN_COUNT+=1)); printf '  %s[ATTENTION]%s %-25s %s\n' "$YELLOW" "$RESET" "$label" "$detail" ;;
    BLOQUANT) ((BLOCK_COUNT+=1)); printf '  %s[BLOQUANT]%s  %-25s %s\n' "$RED" "$RESET" "$label" "$detail" ;;
  esac
}

version_major() { printf '%s' "$1" | sed -E 's/^v?([0-9]+).*/\1/'; }
memory_mib() { awk '/MemTotal:/ { printf "%d", $2 / 1024 }' /proc/meminfo 2>/dev/null; }
disk_mib() { df -Pm /opt 2>/dev/null | awk 'NR==2 {print $4}'; }
service_active() { command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet "$1" 2>/dev/null; }

printf '\n%sNeuribrain WATCH - précontrôle du VPS%s\n' "$BOLD" "$RESET"
printf 'Aucune modification ne sera effectuée pendant ce contrôle.\n\n'

if [[ "$(uname -s 2>/dev/null)" == Linux ]]; then
  line OK 'Système' "Linux $(uname -r)"
else
  line BLOQUANT 'Système' 'Linux est requis.'
fi

if [[ ${EUID:-$(id -u)} -eq 0 ]]; then
  line OK 'Privilèges' 'Exécution administrateur disponible.'
else
  line BLOQUANT 'Privilèges' "Relancez avec sudo: sudo $0"
fi

if [[ -r /etc/os-release ]]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  case "${ID:-}" in
    ubuntu)
      major="$(version_major "${VERSION_ID:-0}")"
      if ((major >= 22)); then line OK 'Distribution' "${PRETTY_NAME:-Ubuntu}"; else line BLOQUANT 'Distribution' 'Ubuntu 22.04 ou supérieur est requis.'; fi
      ;;
    debian)
      major="$(version_major "${VERSION_ID:-0}")"
      if ((major >= 12)); then line OK 'Distribution' "${PRETTY_NAME:-Debian}"; else line BLOQUANT 'Distribution' 'Debian 12 ou supérieur est requis.'; fi
      ;;
    *) line BLOQUANT 'Distribution' "${PRETTY_NAME:-inconnue} n'est pas encore prise en charge." ;;
  esac
else
  line BLOQUANT 'Distribution' '/etc/os-release est introuvable.'
fi

if [[ -d /run/systemd/system ]] && command -v systemctl >/dev/null 2>&1; then
  line OK 'Gestion des services' 'systemd est disponible.'
else
  line BLOQUANT 'Gestion des services' 'systemd est requis.'
fi

case "$(uname -m 2>/dev/null)" in
  x86_64|aarch64|arm64) line OK 'Architecture CPU' "$(uname -m)" ;;
  *) line BLOQUANT 'Architecture CPU' "$(uname -m) n'est pas prise en charge." ;;
esac

ram="$(memory_mib)"; ram="${ram:-0}"
if ((ram < 512)); then line BLOQUANT 'Mémoire vive' "${ram} Mio disponibles; minimum 512 Mio."
elif ((ram < 1024)); then line ATTENTION 'Mémoire vive' "${ram} Mio; 1 Gio ou plus est recommandé."
else line OK 'Mémoire vive' "${ram} Mio détectés."
fi

free_disk="$(disk_mib)"; free_disk="${free_disk:-0}"
if ((free_disk < 2048)); then line BLOQUANT 'Espace disque' "${free_disk} Mio libres; minimum 2 Gio."
elif ((free_disk < 4096)); then line ATTENTION 'Espace disque' "${free_disk} Mio libres; 4 Gio sont recommandés pour la rétention."
else line OK 'Espace disque' "${free_disk} Mio libres sur /."
fi

if command -v apt-get >/dev/null 2>&1; then
  line OK 'Gestionnaire de paquets' 'APT détecté; les dépendances seront installées automatiquement.'
else
  line BLOQUANT 'Gestionnaire de paquets' 'APT est requis pour cette première version.'
fi

if [[ -f "$SOURCE_DIR/package.json" && -f "$SOURCE_DIR/server.mjs" && -d "$SOURCE_DIR/public" ]]; then
  line OK 'Sources WATCH' "$SOURCE_DIR"
else
  line BLOQUANT 'Sources WATCH' "package.json, server.mjs ou public/ manque dans $SOURCE_DIR"
fi

node_ok=false
if command -v node >/dev/null 2>&1; then
  node_version="$(node --version 2>/dev/null || true)"
  if (( $(version_major "$node_version") >= 24 )); then
    node_ok=true; line OK 'Node.js' "$node_version est compatible."
  else
    line ATTENTION 'Node.js' "${node_version:-inconnu}; Node.js 24 sera installé sans supprimer la version existante."
  fi
else
  line ATTENTION 'Node.js' 'Absent; Node.js 24 sera installé automatiquement.'
fi

for host in nodejs.org registry.npmjs.org; do
  if getent ahosts "$host" >/dev/null 2>&1; then
    if command -v curl >/dev/null 2>&1 && curl --fail --silent --head --max-time 10 "https://$host/" >/dev/null; then
      line OK "Réseau: $host" 'DNS et HTTPS opérationnels.'
    else
      line ATTENTION "Réseau: $host" 'DNS opérationnel; HTTPS sera revérifié pendant l’installation.'
    fi
  else
    line BLOQUANT "Réseau: $host" 'Résolution DNS impossible.'
  fi
done

nginx_present=false; apache_present=false
command -v nginx >/dev/null 2>&1 && nginx_present=true
command -v apache2ctl >/dev/null 2>&1 && apache_present=true

case "$WEB_SERVER" in
  auto)
    if $nginx_present && $apache_present; then
      if service_active nginx && ! service_active apache2; then WEB_SERVER=nginx
      elif service_active apache2 && ! service_active nginx; then WEB_SERVER=apache
      else line BLOQUANT 'Serveur web' 'Nginx et Apache coexistent; précisez --web-server nginx ou apache.'
      fi
    elif $nginx_present; then WEB_SERVER=nginx
    elif $apache_present; then WEB_SERVER=apache
    else WEB_SERVER=nginx; line ATTENTION 'Serveur web' 'Aucun détecté; Nginx sera installé automatiquement.'
    fi
    ;;
  nginx|apache|none) ;;
  *) line BLOQUANT 'Serveur web' '--web-server doit valoir auto, nginx, apache ou none.' ;;
esac

if [[ "$WEB_SERVER" == nginx ]]; then
  $nginx_present && line OK 'Connecteur HTTP' 'Nginx détecté; journal JSON ajouté sans remplacer les journaux existants.' \
    || line ATTENTION 'Connecteur HTTP' 'Nginx et son connecteur JSON seront installés.'
elif [[ "$WEB_SERVER" == apache ]]; then
  $apache_present && line OK 'Connecteur HTTP' 'Apache détecté; un journal dédié sera ajouté.' \
    || line ATTENTION 'Connecteur HTTP' 'Apache et son connecteur seront installés.'
elif [[ "$WEB_SERVER" == none ]]; then
  line ATTENTION 'Connecteur HTTP' 'Désactivé: WATCH fonctionnera mais attendra une source de journaux.'
fi

if [[ ! "$WATCH_PORT" =~ ^[0-9]+$ ]] || ((WATCH_PORT < 1024 || WATCH_PORT > 65535)); then
  line BLOQUANT 'Port local WATCH' 'Choisissez un port compris entre 1024 et 65535.'
elif command -v ss >/dev/null 2>&1 && ss -ltnH "sport = :$WATCH_PORT" 2>/dev/null | grep -q .; then
  if service_active neuribrain-watch; then line OK 'Port local WATCH' "$WATCH_PORT est utilisé par l'installation WATCH existante."
  else line BLOQUANT 'Port local WATCH' "$WATCH_PORT est déjà occupé par un autre processus."
  fi
else
  line OK 'Port local WATCH' "$WATCH_PORT est libre sur 127.0.0.1."
fi

if [[ "$WEB_SERVER" != none ]]; then
  if [[ ! "$DASHBOARD_PORT" =~ ^[0-9]+$ ]] || ((DASHBOARD_PORT < 1024 || DASHBOARD_PORT > 65535)); then
    line BLOQUANT 'Port HTTPS dashboard' 'Choisissez un port compris entre 1024 et 65535.'
  elif [[ "$DASHBOARD_PORT" == "$WATCH_PORT" ]]; then
    line BLOQUANT 'Port HTTPS dashboard' 'Le port public doit être différent du port local WATCH.'
  elif command -v ss >/dev/null 2>&1 && ss -ltnH "sport = :$DASHBOARD_PORT" 2>/dev/null | grep -q .; then
    if [[ -e /etc/nginx/conf.d/neuribrain-watch-dashboard.conf || -e /etc/apache2/conf-enabled/neuribrain-watch-dashboard.conf ]]; then
      line OK 'Port HTTPS dashboard' "$DASHBOARD_PORT appartient à l'installation WATCH existante."
    else
      line BLOQUANT 'Port HTTPS dashboard' "$DASHBOARD_PORT est déjà occupé par un autre service."
    fi
  else
    line OK 'Port HTTPS dashboard' "$DASHBOARD_PORT est libre."
  fi
  line ATTENTION 'Certificat HTTPS' 'Un certificat auto-signé sera créé pour le premier accès; remplacez-le par un certificat public pour la production.'
  if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
    if ufw status 2>/dev/null | grep -Eq "^${DASHBOARD_PORT}(/tcp)?[[:space:]]+ALLOW"; then
      line OK 'Pare-feu local' "UFW autorise le port TCP $DASHBOARD_PORT."
    else
      line BLOQUANT 'Pare-feu local' "UFW est actif mais n'autorise pas TCP $DASHBOARD_PORT. Ajoutez explicitement la règle avant l'installation."
    fi
  else
    line OK 'Pare-feu local' 'Aucun blocage UFW actif détecté; les règles du fournisseur restent à vérifier.'
  fi
fi

if [[ -e /opt/neuribrain/apps/watch || -e /etc/systemd/system/neuribrain-watch.service ]]; then
  line ATTENTION 'Installation existante' 'Une mise à niveau avec sauvegarde et rollback sera effectuée.'
else
  line OK 'Installation existante' 'Aucune installation WATCH existante détectée.'
fi

printf '\n%sRésumé du précontrôle%s\n' "$BOLD" "$RESET"
printf '  %s%d OK%s  ·  %s%d avertissement(s)%s  ·  %s%d point(s) bloquant(s)%s\n' \
  "$GREEN" "$OK_COUNT" "$RESET" "$YELLOW" "$WARN_COUNT" "$RESET" "$RED" "$BLOCK_COUNT" "$RESET"

if ((BLOCK_COUNT > 0)); then
  printf '%sINSTALLATION IMPOSSIBLE tant que les points bloquants ne sont pas corrigés.%s\n\n' "$RED" "$RESET"
  exit 2
fi

printf '%sVPS compatible. L’installation peut continuer.%s\n\n' "$GREEN" "$RESET"
exit 0

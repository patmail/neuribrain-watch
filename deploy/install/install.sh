#!/usr/bin/env bash
set -Eeuo pipefail

WATCH_PORT=3205
DASHBOARD_PORT=8443
WEB_SERVER=auto
ASSUME_YES=false
SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
INSTALL_ROOT=/opt/neuribrain/apps
DATA_DIR=/var/lib/neuribrain/watch
ENV_FILE=/etc/neuribrain/watch.env
SERVICE_FILE=/etc/systemd/system/neuribrain-watch.service
APP_USER=neuribrain-watch
LOG_GROUP=neuribrain-watch-logs
STAMP="$(date +%Y%m%d-%H%M%S)"
ROLLBACK_DIR="/var/backups/neuribrain/watch-installer-$STAMP"
PREVIOUS_LINK=''
WEB_BACKUP=''
WEB_CONFIG=''
PUBLISH_CONFIG=''
PUBLISH_BACKUP=''
TLS_DIR=/etc/neuribrain/tls
TLS_CERT="$TLS_DIR/watch.crt"
TLS_KEY="$TLS_DIR/watch.key"
APACHE_BACKUP_MANIFEST=''
INSTALL_STARTED=false
PAIRING_CODE=''

usage() {
  cat <<'EOF'
Usage: sudo ./install.sh [options]

Options:
  --yes                         confirme globalement toutes les actions
  --port PORT                   port loopback du dashboard (défaut: 3205)
  --dashboard-port PORT         port HTTPS public (défaut: 8443)
  --web-server auto|nginx|apache|none
  --source DIR                  dossier source WATCH
  --help
EOF
}

while (($#)); do
  case "$1" in
    --yes|-y) ASSUME_YES=true; shift ;;
    --port) WATCH_PORT="${2:-}"; shift 2 ;;
    --dashboard-port) DASHBOARD_PORT="${2:-}"; shift 2 ;;
    --web-server) WEB_SERVER="${2:-}"; shift 2 ;;
    --source) SOURCE_DIR="$(cd "${2:-}" && pwd)"; shift 2 ;;
    --help|-h) usage; exit 0 ;;
    *) printf 'Option inconnue: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
done

if [[ "$WEB_SERVER" == auto ]] && ! command -v nginx >/dev/null 2>&1 && ! command -v apache2ctl >/dev/null 2>&1 && ! $ASSUME_YES && [[ -t 0 ]]; then
  printf '\nAucun serveur web détecté.\n  1) Nginx (recommandé)\n  2) Apache 2.4\n'
  read -r -p 'Votre choix [1/2] : ' web_choice
  case "$web_choice" in 2) WEB_SERVER=apache ;; *) WEB_SERVER=nginx ;; esac
fi

PREFLIGHT="$SOURCE_DIR/deploy/install/preflight.sh"
[[ -x "$PREFLIGHT" ]] || chmod +x "$PREFLIGHT"

printf '\n=== 1/5 · Précontrôle non destructif ===\n'
set +e
"$PREFLIGHT" --port "$WATCH_PORT" --dashboard-port "$DASHBOARD_PORT" --web-server "$WEB_SERVER" --source "$SOURCE_DIR"
preflight_status=$?
set -e
if ((preflight_status != 0)); then
  printf 'Installation arrêtée: le précontrôle a détecté un blocage.\n' >&2
  exit "$preflight_status"
fi

nginx_present=false; apache_present=false
command -v nginx >/dev/null 2>&1 && nginx_present=true
command -v apache2ctl >/dev/null 2>&1 && apache_present=true
if [[ "$WEB_SERVER" == auto ]]; then
  if $nginx_present && $apache_present; then
    if systemctl is-active --quiet nginx && ! systemctl is-active --quiet apache2; then WEB_SERVER=nginx; else WEB_SERVER=apache; fi
  elif $nginx_present; then WEB_SERVER=nginx
  elif $apache_present; then WEB_SERVER=apache
  else WEB_SERVER=nginx
  fi
fi

printf '=== 2/5 · Plan d’installation ===\n'
printf '  - installer automatiquement les paquets système requis;\n'
printf '  - installer Node.js 24 si nécessaire;\n'
printf '  - créer le compte isolé %s et les données dans %s;\n' "$APP_USER" "$DATA_DIR"
printf '  - installer WATCH sur 127.0.0.1:%s, inaccessible directement depuis Internet;\n' "$WATCH_PORT"
if [[ "$WEB_SERVER" == none ]]; then
  printf '  - ne modifier aucun serveur web (collecteur en attente).\n'
else
  printf '  - configurer le connecteur de journaux %s sans remplacer les journaux existants;\n' "$WEB_SERVER"
  printf '  - publier /watch/ en HTTPS authentifié sur le port %s.\n' "$DASHBOARD_PORT"
fi
printf '  - sauvegarder toute configuration remplacée dans %s.\n\n' "$ROLLBACK_DIR"

if ! $ASSUME_YES; then
  read -r -p 'Autoriser ces modifications ? [o/N] ' answer
  [[ "$answer" =~ ^[oOyY]([uUiIeEsS])?$ ]] || { printf 'Installation annulée.\n'; exit 0; }
fi

rollback() {
  local status=$?
  ((status == 0)) && return
  printf '\nERREUR: installation interrompue. Tentative de rollback...\n' >&2
  if $INSTALL_STARTED; then
    systemctl stop neuribrain-watch.service >/dev/null 2>&1 || true
    if [[ -n "$PREVIOUS_LINK" && -e "$PREVIOUS_LINK" ]]; then
      ln -sfn "$PREVIOUS_LINK" "$INSTALL_ROOT/watch"
      systemctl daemon-reload || true
      systemctl start neuribrain-watch.service >/dev/null 2>&1 || true
    fi
    if [[ -n "$WEB_BACKUP" && -f "$WEB_BACKUP" && -n "$WEB_CONFIG" ]]; then
      cp -a "$WEB_BACKUP" "$WEB_CONFIG" || true
    elif [[ -n "$WEB_CONFIG" ]]; then
      rm -f -- "$WEB_CONFIG"
    fi
    if [[ -n "$PUBLISH_BACKUP" && -f "$PUBLISH_BACKUP" && -n "$PUBLISH_CONFIG" ]]; then
      cp -a "$PUBLISH_BACKUP" "$PUBLISH_CONFIG" || true
    elif [[ -n "$PUBLISH_CONFIG" ]]; then
      rm -f -- "$PUBLISH_CONFIG"
    fi
    if [[ -n "$APACHE_BACKUP_MANIFEST" && -f "$APACHE_BACKUP_MANIFEST" ]]; then
      while IFS='|' read -r target backup; do
        [[ -f "$backup" ]] && cp -a "$backup" "$target" || true
      done <"$APACHE_BACKUP_MANIFEST"
    fi
    if [[ "$WEB_SERVER" == nginx ]] && command -v nginx >/dev/null 2>&1; then nginx -t >/dev/null 2>&1 && systemctl reload nginx || true; fi
    if [[ "$WEB_SERVER" == apache ]] && command -v apache2ctl >/dev/null 2>&1; then apache2ctl configtest >/dev/null 2>&1 && systemctl reload apache2 || true; fi
  fi
  printf 'Rollback terminé. Les données persistantes n’ont pas été supprimées.\n' >&2
  exit "$status"
}
trap rollback ERR

INSTALL_STARTED=true
mkdir -p "$ROLLBACK_DIR"
if [[ -L "$INSTALL_ROOT/watch" ]]; then PREVIOUS_LINK="$(readlink -f "$INSTALL_ROOT/watch")"; fi
[[ -f "$SERVICE_FILE" ]] && cp -a "$SERVICE_FILE" "$ROLLBACK_DIR/neuribrain-watch.service"
[[ -f "$ENV_FILE" ]] && cp -a "$ENV_FILE" "$ROLLBACK_DIR/watch.env"

export DEBIAN_FRONTEND=noninteractive
printf '\n=== 3/5 · Dépendances et connecteur %s ===\n' "$WEB_SERVER"
apt-get update -qq
packages=(ca-certificates curl jq sqlite3 tar xz-utils logrotate iproute2 openssl)
[[ "$WEB_SERVER" == nginx ]] && packages+=(nginx)
[[ "$WEB_SERVER" == apache ]] && packages+=(apache2)
apt-get install -y --no-install-recommends "${packages[@]}"

install_node() {
  local current=0 arch node_arch sums archive node_dir
  command -v node >/dev/null 2>&1 && current="$(node --version | sed -E 's/^v([0-9]+).*/\1/')"
  ((current >= 24)) && return
  case "$(uname -m)" in x86_64) node_arch=x64 ;; aarch64|arm64) node_arch=arm64 ;; esac
  sums="$(mktemp)"
  curl --fail --silent --show-error --location https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt -o "$sums"
  archive="$(awk -v arch="linux-$node_arch.tar.xz" '$2 ~ arch "$" {print $2; exit}' "$sums")"
  [[ -n "$archive" ]]
  curl --fail --silent --show-error --location "https://nodejs.org/dist/latest-v24.x/$archive" -o "/tmp/$archive"
  (cd /tmp && grep "  $archive$" "$sums" | sha256sum --check --status)
  node_dir="/usr/local/lib/${archive%.tar.xz}"
  rm -rf -- "$node_dir"
  mkdir -p /usr/local/lib
  tar -xJf "/tmp/$archive" -C /usr/local/lib
  for binary in node npm npx corepack; do ln -sfn "$node_dir/bin/$binary" "/usr/local/bin/$binary"; done
  rm -f -- "/tmp/$archive" "$sums"
}
install_node
node --version
npm --version

getent group "$LOG_GROUP" >/dev/null || groupadd --system "$LOG_GROUP"
if ! id "$APP_USER" >/dev/null 2>&1; then
  useradd --system --home-dir "$DATA_DIR" --shell /usr/sbin/nologin --gid "$LOG_GROUP" "$APP_USER"
fi
usermod -a -G "$LOG_GROUP" "$APP_USER"
install -d -o root -g root -m 0755 "$INSTALL_ROOT"
install -d -o "$APP_USER" -g "$LOG_GROUP" -m 0750 "$DATA_DIR"
install -d -o root -g root -m 0755 /etc/neuribrain
install -d -o root -g root -m 0700 "$TLS_DIR"

dashboard_host="$(hostname -f 2>/dev/null || hostname)"
dashboard_ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
[[ "$dashboard_host" =~ ^[A-Za-z0-9.-]+$ ]] || dashboard_host=localhost
if [[ ! "$dashboard_ip" =~ ^[0-9A-Fa-f:.]+$ ]]; then dashboard_ip=''; fi
tls_san="DNS:$dashboard_host"
[[ -n "$dashboard_ip" ]] && tls_san="$tls_san,IP:$dashboard_ip"
dashboard_address="${dashboard_ip:-$dashboard_host}"
if [[ "$dashboard_address" == *:* ]]; then dashboard_address="[$dashboard_address]"; fi
dashboard_url="https://$dashboard_address:$DASHBOARD_PORT/watch/"
openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 397 \
  -subj "/CN=$dashboard_host" -addext "subjectAltName=$tls_san" \
  -keyout "$TLS_KEY" -out "$TLS_CERT" >/dev/null 2>&1
chmod 0600 "$TLS_KEY"; chmod 0644 "$TLS_CERT"

if [[ "$WEB_SERVER" == nginx ]]; then
  LOG_PATH=/var/log/nginx/neuribrain-watch-access.json.log
  WEB_CONFIG=/etc/nginx/conf.d/neuribrain-watch-log.conf
  [[ -f "$WEB_CONFIG" ]] && WEB_BACKUP="$ROLLBACK_DIR/$(basename "$WEB_CONFIG")" && cp -a "$WEB_CONFIG" "$WEB_BACKUP"
  touch "$LOG_PATH"
  chown root:"$LOG_GROUP" "$LOG_PATH"
  chmod 0640 "$LOG_PATH"
  cat >"$WEB_CONFIG" <<'EOF'
log_format neuribrain_watch_json escape=json '{"time":"$time_iso8601","host":"$host","ip":"$remote_addr","country":"XX","method":"$request_method","path":"$uri","status":$status,"bytes":$body_bytes_sent,"requestTime":$request_time,"userAgent":"$http_user_agent","cfRay":""}';
access_log /var/log/nginx/neuribrain-watch-access.json.log neuribrain_watch_json;
EOF
  PUBLISH_CONFIG=/etc/nginx/conf.d/neuribrain-watch-dashboard.conf
  [[ -f "$PUBLISH_CONFIG" ]] && PUBLISH_BACKUP="$ROLLBACK_DIR/$(basename "$PUBLISH_CONFIG").bak" && cp -a "$PUBLISH_CONFIG" "$PUBLISH_BACKUP"
  cat >"$PUBLISH_CONFIG" <<EOF
limit_req_zone \$binary_remote_addr zone=neuribrain_watch_api:10m rate=10r/s;
server {
    listen $DASHBOARD_PORT ssl;
    listen [::]:$DASHBOARD_PORT ssl;
    server_name _;
    ssl_certificate $TLS_CERT;
    ssl_certificate_key $TLS_KEY;
    ssl_protocols TLSv1.2 TLSv1.3;
    server_tokens off;
    client_max_body_size 4k;
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;
    location = /watch { return 302 /watch/; }
    location ^~ /watch/ {
        limit_req zone=neuribrain_watch_api burst=30 nodelay;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_pass http://127.0.0.1:$WATCH_PORT/;
    }
}
EOF
  nginx -t
  systemctl enable --now nginx
  systemctl reload nginx
elif [[ "$WEB_SERVER" == apache ]]; then
  LOG_PATH="$DATA_DIR/access.json.log"
  WEB_CONFIG=/etc/apache2/conf-available/neuribrain-watch-log.conf
  APACHE_VHOST_INCLUDE=/etc/apache2/neuribrain-watch-vhost.conf
  APACHE_BACKUP_MANIFEST="$ROLLBACK_DIR/apache-vhosts.manifest"
  [[ -f "$WEB_CONFIG" ]] && WEB_BACKUP="$ROLLBACK_DIR/$(basename "$WEB_CONFIG")" && cp -a "$WEB_CONFIG" "$WEB_BACKUP"
  touch "$LOG_PATH" "$APACHE_BACKUP_MANIFEST"
  chown root:"$LOG_GROUP" "$LOG_PATH"
  chmod 0640 "$LOG_PATH"
  cat >"$WEB_CONFIG" <<'EOF'
LogFormat "{\"time\":\"%{%Y-%m-%dT%H:%M:%S%z}t\",\"host\":\"%v\",\"ip\":\"%a\",\"country\":\"XX\",\"method\":\"%m\",\"path\":\"%U\",\"status\":%>s,\"bytes\":%B,\"requestUs\":%D,\"userAgent\":\"%{User-Agent}i\",\"cfRay\":\"%{CF-Ray}i\"}" neuribrain_watch_json
EOF
  printf 'CustomLog %s neuribrain_watch_json\n' "$LOG_PATH" >"$APACHE_VHOST_INCLUDE"
  PUBLISH_CONFIG=/etc/apache2/conf-available/neuribrain-watch-dashboard.conf
  [[ -f "$PUBLISH_CONFIG" ]] && PUBLISH_BACKUP="$ROLLBACK_DIR/$(basename "$PUBLISH_CONFIG").bak" && cp -a "$PUBLISH_CONFIG" "$PUBLISH_BACKUP"
  cat >"$PUBLISH_CONFIG" <<EOF
Listen $DASHBOARD_PORT
ServerTokens Prod
ServerSignature Off
<VirtualHost *:$DASHBOARD_PORT>
    ServerName $dashboard_host
    SSLEngine on
    SSLCertificateFile $TLS_CERT
    SSLCertificateKeyFile $TLS_KEY
    SSLProtocol -all +TLSv1.2 +TLSv1.3
    ProxyPreserveHost On
    ProxyPass /watch/ http://127.0.0.1:$WATCH_PORT/
    ProxyPassReverse /watch/ http://127.0.0.1:$WATCH_PORT/
    RedirectMatch 302 ^/watch$ /watch/
    Header always set Strict-Transport-Security "max-age=31536000"
    Header always set X-Content-Type-Options "nosniff"
    Header always set X-Frame-Options "DENY"
    LimitRequestBody 4096
</VirtualHost>
EOF
  a2enmod ssl proxy proxy_http headers >/dev/null
  a2enconf neuribrain-watch-log >/dev/null
  a2enconf neuribrain-watch-dashboard >/dev/null
  for enabled_site in /etc/apache2/sites-enabled/*.conf; do
    [[ -e "$enabled_site" ]] || continue
    site="$(readlink -f "$enabled_site")"
    backup="$ROLLBACK_DIR/apache-site-$(basename "$site")"
    cp -a "$site" "$backup"
    printf '%s|%s\n' "$site" "$backup" >>"$APACHE_BACKUP_MANIFEST"
    if ! grep -qF 'IncludeOptional /etc/apache2/neuribrain-watch-vhost.conf' "$site"; then
      sed -i '0,/<VirtualHost[[:space:]][^>]*>/s||&\n    IncludeOptional /etc/apache2/neuribrain-watch-vhost.conf|' "$site"
    fi
  done
  apache2ctl configtest
  systemctl enable --now apache2
  systemctl reload apache2
else
  LOG_PATH="$DATA_DIR/access.json.log"
  touch "$LOG_PATH"
  chown "$APP_USER":"$LOG_GROUP" "$LOG_PATH"
  chmod 0640 "$LOG_PATH"
fi

LOGROTATE_RELOAD=true
[[ "$WEB_SERVER" == nginx ]] && LOGROTATE_RELOAD='systemctl reload nginx'
[[ "$WEB_SERVER" == apache ]] && LOGROTATE_RELOAD='systemctl reload apache2'
cat >/etc/logrotate.d/neuribrain-watch <<EOF
$LOG_PATH {
  daily
  rotate 14
  missingok
  notifempty
  compress
  delaycompress
  create 0640 root $LOG_GROUP
  sharedscripts
  postrotate
    $LOGROTATE_RELOAD >/dev/null 2>&1 || true
  endscript
}
EOF

printf '\n=== 4/5 · Installation de WATCH ===\n'
version="$(node -e "const p=require('$SOURCE_DIR/package.json'); process.stdout.write(p.version)")"
release="$INSTALL_ROOT/watch-$version-$STAMP"
install -d -o root -g root -m 0755 "$release"
tar -C "$SOURCE_DIR" -cf - \
  package.json package-lock.json README.md .env.example server.mjs src public \
  scripts/update-geo-db.mjs scripts/import-legacy.mjs scripts/reclassify-events.mjs scripts/watch-access.mjs \
  | tar -C "$release" -xf -
(cd "$release" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
# Les producteurs, seeds, bases et tests synthétiques restent dans le dépôt de
# développement. Ils ne sont jamais copiés dans la release de production.
node - "$release/package.json" <<'NODE'
const fs = require('node:fs');
const file = process.argv[2];
const value = JSON.parse(fs.readFileSync(file, 'utf8'));
delete value.scripts.seed;
delete value.scripts['demo:produce'];
delete value.scripts.dev;
fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
NODE
chown -R root:root "$release"
find "$release" -type d -exec chmod 0755 {} +
find "$release" -type f -exec chmod 0644 {} +
if [[ -d "$release/deploy" ]]; then
  find "$release/deploy" -type f -name '*.sh' -exec chmod 0755 {} +
fi
ln -sfn "$release" "$INSTALL_ROOT/watch"

ensure_env() {
  local key="$1" value="$2"
  if grep -q "^${key}=" "$ENV_FILE" 2>/dev/null; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$key" "$value" >>"$ENV_FILE"
  fi
}
touch "$ENV_FILE"
chmod 0600 "$ENV_FILE"; chown root:root "$ENV_FILE"
ensure_env NODE_ENV production
ensure_env OBSERVATORY_HOST 127.0.0.1
ensure_env OBSERVATORY_PORT "$WATCH_PORT"
ensure_env OBSERVATORY_AUTH_MODE local
ensure_env OBSERVATORY_DB_PATH "$DATA_DIR/watch.sqlite"
ensure_env OBSERVATORY_LOG_PATH "$LOG_PATH"
ensure_env OBSERVATORY_GEO_DB_PATH "$DATA_DIR/dbip-city-lite.mmdb"
ensure_env OBSERVATORY_RAW_RETENTION_DAYS 90
ensure_env OBSERVATORY_OPENAI_MODEL gpt-5.6-sol
ensure_env OBSERVATORY_WEB_SERVER "$WEB_SERVER"

cat >"$SERVICE_FILE" <<EOF
[Unit]
Description=Neuribrain WATCH passive web observatory
After=network.target

[Service]
Type=simple
User=$APP_USER
Group=$LOG_GROUP
SupplementaryGroups=$LOG_GROUP
WorkingDirectory=$INSTALL_ROOT/watch
ExecStart=/usr/local/bin/node server.mjs
EnvironmentFile=$ENV_FILE
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
ReadWritePaths=$DATA_DIR

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable neuribrain-watch.service
systemctl restart neuribrain-watch.service

cat >/usr/local/sbin/neuribrain-watch-access <<EOF
#!/usr/bin/env bash
set -euo pipefail
if ((EUID != 0)); then
  printf 'Relancez avec sudo: sudo neuribrain-watch-access %s\\n' "\$*" >&2
  exit 2
fi
WATCH_SERVICE_STATE="\$(systemctl is-active neuribrain-watch.service 2>/dev/null || true)"
WATCH_COLLECTOR_STATE="\$(curl --fail --silent http://127.0.0.1:$WATCH_PORT/health 2>/dev/null | jq -r '.collector // "inconnu"' 2>/dev/null || printf 'inaccessible')"
WATCH_WEB_SERVER_STATE="\$(systemctl is-active ${WEB_SERVER/nginx/nginx} 2>/dev/null || true)"
if [[ '$WEB_SERVER' == 'apache' ]]; then WATCH_WEB_SERVER_STATE="\$(systemctl is-active apache2 2>/dev/null || true)"; fi
export WATCH_SERVICE_STATE WATCH_COLLECTOR_STATE WATCH_WEB_SERVER_STATE
export WATCH_WEB_SERVER='$WEB_SERVER'
export WATCH_DASHBOARD_URL='$dashboard_url'
exec runuser -u $APP_USER -- /usr/local/bin/node $INSTALL_ROOT/watch/scripts/watch-access.mjs --db $DATA_DIR/watch.sqlite "\$@"
EOF
chmod 0755 /usr/local/sbin/neuribrain-watch-access

printf '\n=== 5/5 · Contrôle fonctionnel ===\n'
healthy=false
for _ in {1..30}; do
  if curl --fail --silent "http://127.0.0.1:$WATCH_PORT/health" >/dev/null; then healthy=true; break; fi
  sleep 1
done
$healthy
systemctl is-active --quiet neuribrain-watch.service
curl --fail --silent "http://127.0.0.1:$WATCH_PORT/api/auth/status" | jq -e '.mode == "local" and .authenticated == false' >/dev/null
sqlite3 "$DATA_DIR/watch.sqlite" 'PRAGMA integrity_check;' | grep -qx ok
ss -ltnH "sport = :$WATCH_PORT" | grep -q '127.0.0.1'
if [[ "$WEB_SERVER" != none ]]; then
  curl --insecure --fail --silent "$dashboard_url" >/dev/null
  [[ "$(curl --insecure --silent --output /dev/null --write-out '%{http_code}' "${dashboard_url}api/session")" == 401 ]]
  test_pairing="$(runuser -u "$APP_USER" -- /usr/local/bin/node "$INSTALL_ROOT/watch/scripts/watch-access.mjs" --db "$DATA_DIR/watch.sqlite" pair --json)"
  test_code="$(jq -r '.code' <<<"$test_pairing")"
  cookie_jar="$(mktemp)"; chmod 0600 "$cookie_jar"
  curl --insecure --fail --silent --cookie-jar "$cookie_jar" -H 'Content-Type: application/json' \
    --data "$(jq -cn --arg code "$test_code" '{code:$code,remember_device:false}')" "${dashboard_url}api/auth/pair" >/dev/null
  curl --insecure --fail --silent --cookie "$cookie_jar" "${dashboard_url}api/session" | jq -e '.identity.mode == "local" and .demo == false' >/dev/null
  rm -f -- "$cookie_jar"
  runuser -u "$APP_USER" -- /usr/local/bin/node "$INSTALL_ROOT/watch/scripts/watch-access.mjs" --db "$DATA_DIR/watch.sqlite" revoke-all --json >/dev/null
fi
pairing_json="$(runuser -u "$APP_USER" -- /usr/local/bin/node "$INSTALL_ROOT/watch/scripts/watch-access.mjs" --db "$DATA_DIR/watch.sqlite" pair --expires-minutes 15 --json)"
PAIRING_CODE="$(jq -r '.code' <<<"$pairing_json")"

trap - ERR
printf '\nINSTALLATION RÉUSSIE\n'
printf '  [OK] Service WATCH actif\n'
printf '  [OK] SQLite intègre: %s/watch.sqlite\n' "$DATA_DIR"
printf '  [OK] Backend limité à 127.0.0.1:%s\n' "$WATCH_PORT"
printf '  [OK] Connecteur de journaux: %s\n' "$WEB_SERVER"
if [[ "$WEB_SERVER" != none ]]; then
  printf '  [OK] Dashboard HTTPS protégé par appairage: %s\n' "$dashboard_url"
  printf '  [OK] Accès anonyme refusé et session authentifiée validée\n'
fi
printf '  [OK] Rollback conservé dans: %s\n\n' "$ROLLBACK_DIR"
printf 'Ouvrez le dashboard: %s\n' "$dashboard_url"
printf 'CODE D APPAIRAGE (affiché une seule fois): %s\n' "$PAIRING_CODE"
printf 'Ce code expire dans 15 minutes, après 5 erreurs ou dès sa première utilisation.\n'
printf 'Nouveau code: sudo neuribrain-watch-access pair\n'
printf 'Etat complet et nouveau poste: sudo neuribrain-watch-access connect\n'
printf 'Appareils: sudo neuribrain-watch-access sessions\n'
printf 'Le certificat initial est auto-signé: vérifiez son empreinte avant de confirmer l’exception navigateur.\n'
printf 'Empreinte SHA-256: '; openssl x509 -in "$TLS_CERT" -noout -fingerprint -sha256 | sed 's/^.*=//'
PAIRING_CODE=''
printf 'OpenAI est facultatif. Ajoutez ultérieurement OPENAI_API_KEY dans %s (mode 0600).\n' "$ENV_FILE"

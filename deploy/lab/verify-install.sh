#!/usr/bin/env bash
set -euo pipefail

database=/var/lib/neuribrain/watch/watch.sqlite
before="$(sudo sqlite3 "$database" 'SELECT count(*) FROM events;')"
target="$(hostname -I | awk '{print $1}')"
curl -fsS -A 'WATCH-Installer-Test/1.0' "http://$target/" >/dev/null
sleep 3
after="$(sudo sqlite3 "$database" 'SELECT count(*) FROM events;')"

printf 'events_before=%s\nevents_after=%s\n' "$before" "$after"
((after > before))
if systemctl is-active --quiet nginx; then
  sudo nginx -t
  systemctl is-active --quiet neuribrain-watch nginx
  log_path=/var/log/nginx/neuribrain-watch-access.json.log
elif systemctl is-active --quiet apache2; then
  sudo apache2ctl configtest
  systemctl is-active --quiet neuribrain-watch apache2
  log_path=/var/lib/neuribrain/watch/access.json.log
else
  printf 'Aucun serveur web actif.\n' >&2
  exit 1
fi
curl -fsS http://127.0.0.1:3205/health | jq -e '.status == "ok"'
[[ "$(curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1:3205/api/session)" == 401 ]]
pairing="$(sudo neuribrain-watch-access pair --json)"
pairing_code="$(jq -r '.code' <<<"$pairing")"
cookie_jar="$(mktemp)"; chmod 0600 "$cookie_jar"
curl -fsS -c "$cookie_jar" -H 'Content-Type: application/json' \
  --data "$(jq -cn --arg code "$pairing_code" '{code:$code,remember_device:false}')" \
  http://127.0.0.1:3205/api/auth/pair >/dev/null
curl -fsS -b "$cookie_jar" http://127.0.0.1:3205/api/session | jq -e '.identity.mode == "local"'
curl -fsS -b "$cookie_jar" 'http://127.0.0.1:3205/api/dashboard?range=1h' \
  | jq '{total: .summary.total, latest: .recent[0].path}'
sudo neuribrain-watch-access sessions --json | jq -e 'map(select(.revoked_at == null)) | length == 1'
sudo neuribrain-watch-access revoke-all --json | jq -e '.revoked == 1'
[[ "$(curl -sS -b "$cookie_jar" -o /dev/null -w '%{http_code}' http://127.0.0.1:3205/api/session)" == 401 ]]
rm -f -- "$cookie_jar"
ss -ltnH 'sport = :3205' | grep -q '127.0.0.1'

printf 'production_scripts:\n'
find /opt/neuribrain/apps/watch/scripts -maxdepth 1 -type f -printf '%f\n' | sort
! grep -q 'demo:produce' /opt/neuribrain/apps/watch/package.json
! find /opt/neuribrain/apps/watch -iname '*demo*' -print -quit | grep -q .
test -x /usr/local/sbin/neuribrain-watch-access
sudo stat -c '%U:%G %a %n' \
  /etc/neuribrain/watch.env \
  /var/lib/neuribrain/watch \
  "$log_path"

printf 'VERIFY_INSTALL_OK\n'

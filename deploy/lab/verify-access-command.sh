#!/usr/bin/env bash
set -euo pipefail

status_json="$(sudo neuribrain-watch-access status --json)"
jq -e '.service == "active" and .collector == "synced" and
  .webServerState == "active" and (.dashboardUrl | startswith("https://"))' \
  <<<"$status_json" >/dev/null

connect_json="$(sudo neuribrain-watch-access connect --json)"
pairing_code="$(jq -r '.pairingCode.code' <<<"$connect_json")"
cookie_jar="$(mktemp)"
trap 'rm -f -- "$cookie_jar"' EXIT

curl -fsS -c "$cookie_jar" -H 'Content-Type: application/json' \
  --data "$(jq -cn --arg code "$pairing_code" '{code:$code,remember_device:false}')" \
  http://127.0.0.1:3205/api/auth/pair >/dev/null
curl -fsS -b "$cookie_jar" http://127.0.0.1:3205/api/session \
  | jq -e '.identity.mode == "local"' >/dev/null
sudo neuribrain-watch-access revoke-all --json >/dev/null

printf 'STATUS_CONNECT_CLIENT_OK\n'

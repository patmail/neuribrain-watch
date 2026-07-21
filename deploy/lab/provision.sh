#!/usr/bin/env bash
set -Eeuo pipefail

profile="${1:-base}"
export DEBIAN_FRONTEND=noninteractive

case "$profile" in
  base|nginx|apache) ;;
  *)
    echo "Profil de laboratoire invalide: $profile" >&2
    exit 64
    ;;
esac

apt-get update -qq
apt-get install -y --no-install-recommends \
  ca-certificates \
  curl \
  jq \
  sqlite3 \
  sudo

case "$profile" in
  nginx)
    apt-get install -y --no-install-recommends nginx
    systemctl enable --now nginx
    ;;
  apache)
    apt-get install -y --no-install-recommends apache2
    systemctl enable --now apache2
    ;;
esac

install -d -o root -g root -m 0755 /etc/neuribrain-watch-lab
printf '%s\n' "$profile" > /etc/neuribrain-watch-lab/profile
chmod 0644 /etc/neuribrain-watch-lab/profile

echo "WATCH lab provisionne: profile=$profile"

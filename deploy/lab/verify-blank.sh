#!/usr/bin/env bash
set -euo pipefail
. /etc/os-release
printf 'OS=%s\n' "$PRETTY_NAME"
printf 'WATCH_UNIT=%s\n' "$(systemctl list-unit-files neuribrain-watch.service --no-legend 2>/dev/null | wc -l)"
if [[ -e /var/lib/neuribrain/watch ]]; then printf 'WATCH_DIR=present\n'; else printf 'WATCH_DIR=absent\n'; fi
if command -v nginx >/dev/null; then printf 'NGINX=present\n'; else printf 'NGINX=absent\n'; fi
if command -v apache2ctl >/dev/null; then printf 'APACHE=present\n'; else printf 'APACHE=absent\n'; fi
if command -v node >/dev/null; then printf 'NODE=present\n'; else printf 'NODE=absent\n'; fi
printf 'SSH=%s\n' "$(systemctl is-active ssh)"
printf 'DISK_FREE_MIB=%s\n' "$(df -Pm / | awk 'NR==2 {print $4}')"

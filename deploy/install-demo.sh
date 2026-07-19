#!/usr/bin/env bash
set -euo pipefail

stamp=20260719-133e5b8
release=/opt/neuribrain/apps/watch-demo-133e5b8
nginx=/etc/nginx/sites-available/neuribrain-internal

sudo cp -a "$nginx" "$nginx.before-watch-$stamp"
if ! id -u neuribrain-watch-demo >/dev/null 2>&1; then
  sudo useradd --system --home /var/lib/neuribrain/watch-demo --shell /usr/sbin/nologin neuribrain-watch-demo
fi
sudo install -d -o root -g root -m 0755 "$release"
sudo tar -xzf /tmp/neuribrain-watch-v0.3.0.tar.gz -C "$release"
cd "$release"
sudo npm ci --omit=dev --ignore-scripts
sudo chown -R root:root "$release"
sudo find "$release" -type d -exec chmod 0755 {} +
sudo find "$release" -type f -exec chmod 0644 {} +
sudo install -d -o neuribrain-watch-demo -g neuribrain-watch-demo -m 0750 /var/lib/neuribrain/watch-demo
sudo ln -sfn "$release" /opt/neuribrain/apps/watch-demo
sudo install -o root -g root -m 0644 /tmp/neuribrain-watch-demo.service /etc/systemd/system/neuribrain-watch-demo.service
sudo systemctl daemon-reload
sudo systemctl enable --now neuribrain-watch-demo.service
for _ in 1 2 3 4 5 6 7 8 9 10; do
  curl -fsS http://127.0.0.1:3206/health >/dev/null && break
  sleep 1
done
curl -fsS http://127.0.0.1:3206/api/session | grep -q '"demo":true'

sudo install -o root -g root -m 0644 /tmp/nginx-watch-demo.conf /etc/nginx/snippets/neuribrain-watch-demo.conf
if ! sudo grep -q 'neuribrain-watch-demo.conf' "$nginx"; then
  sudo sed -i '/^[[:space:]]*root \/srv\/neuribrain\/apps\/hub\/public;/i\    include /etc/nginx/snippets/neuribrain-watch-demo.conf;' "$nginx"
fi
if ! sudo nginx -t; then
  sudo cp -a "$nginx.before-watch-$stamp" "$nginx"
  sudo nginx -t
  exit 1
fi
sudo systemctl reload nginx

echo DEPLOY_OK
sudo systemctl is-active neuribrain-watch-demo nginx neuribrain-observatory
curl -fsS 'http://127.0.0.1:3206/api/dashboard?range=365d' | grep -o '"total":[0-9]*' | head -1

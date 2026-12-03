#!/usr/bin/env bash
# One-shot Shipyard server setup for Ubuntu 22.04 / 24.04 (x86 or ARM).
# Run it on the server as a user that can sudo:
#
#   DASHBOARD_HOST=shipyard.example.com APPS_DOMAIN=apps.example.com bash setup.sh
#
# Safe to run again: it updates Shipyard and keeps your existing .env.
set -euo pipefail

: "${DASHBOARD_HOST:?Set DASHBOARD_HOST, e.g. shipyard.example.com}"
: "${APPS_DOMAIN:?Set APPS_DOMAIN, e.g. apps.example.com}"
REPO_URL="${REPO_URL:-https://github.com/Yashasshetty21/Shipyard.git}"
APP_USER=shipyard
APP_DIR="/home/$APP_USER/shipyard"
export DEBIAN_FRONTEND=noninteractive
DASHBOARD_HOST="$(echo "$DASHBOARD_HOST" | tr '[:upper:]' '[:lower:]')"
APPS_DOMAIN="$(echo "$APPS_DOMAIN" | tr '[:upper:]' '[:lower:]' | sed 's/^\*\.//')"

echo "==> Installing system packages"
sudo apt-get update -y
sudo apt-get install -y git curl openssl python3 python3-venv python3-pip \
  debian-keyring debian-archive-keyring apt-transport-https gnupg

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  echo "==> Installing Node.js 24"
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

if ! command -v caddy >/dev/null; then
  echo "==> Installing Caddy (automatic HTTPS)"
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
    | sudo gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
    | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y caddy
fi

echo "==> Creating the '$APP_USER' user"
id -u "$APP_USER" >/dev/null 2>&1 || sudo useradd --create-home --shell /bin/bash "$APP_USER"

echo "==> Getting Shipyard"
if [ -d "$APP_DIR/.git" ]; then
  sudo -u "$APP_USER" git -C "$APP_DIR" pull --ff-only
else
  sudo -u "$APP_USER" git clone "$REPO_URL" "$APP_DIR"
fi
sudo -u "$APP_USER" bash -c "cd '$APP_DIR' && npm install --omit=dev --no-audit --no-fund"

if [ ! -f "$APP_DIR/.env" ]; then
  if [ -n "${SHIPYARD_PASSWORD:-}" ]; then
    [ "${#SHIPYARD_PASSWORD}" -ge 12 ] || { echo "SHIPYARD_PASSWORD must be at least 12 characters."; exit 1; }
    PASSWORD="$SHIPYARD_PASSWORD"
  else
    PASSWORD="$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-24)"
    NEW_PASSWORD="$PASSWORD"
  fi
  sudo -u "$APP_USER" tee "$APP_DIR/.env" >/dev/null <<EOF
SHIPYARD_DOMAIN=$APPS_DOMAIN
SHIPYARD_DASHBOARD_HOST=$DASHBOARD_HOST
SHIPYARD_PASSWORD=$PASSWORD
SHIPYARD_SSH=$APP_USER@$DASHBOARD_HOST
# Optional, for the AI deploy doctor:
# GEMINI_API_KEY=
EOF
  sudo chmod 600 "$APP_DIR/.env"
fi

echo "==> Configuring Caddy"
sed "s/{{DASHBOARD_HOST}}/$DASHBOARD_HOST/g" "$APP_DIR/deploy/Caddyfile" | sudo tee /etc/caddy/Caddyfile >/dev/null
sudo systemctl enable caddy >/dev/null
sudo systemctl restart caddy

echo "==> Installing the Shipyard service"
sudo cp "$APP_DIR/deploy/shipyard.service" /etc/systemd/system/shipyard.service
sudo systemctl daemon-reload
sudo systemctl enable shipyard >/dev/null
sudo systemctl restart shipyard

echo "==> Opening ports 80 and 443"
if command -v ufw >/dev/null && sudo ufw status | grep -q "Status: active"; then
  sudo ufw allow 80/tcp
  sudo ufw allow 443/tcp
fi
# Oracle Cloud's Ubuntu images block everything except SSH with iptables.
if sudo iptables -S INPUT 2>/dev/null | grep -q -- "-j REJECT"; then
  for port in 443 80; do
    sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null \
      || sudo iptables -I INPUT 1 -p tcp --dport "$port" -j ACCEPT
  done
  sudo apt-get install -y iptables-persistent >/dev/null
  sudo netfilter-persistent save >/dev/null
fi

sleep 2
echo
if systemctl is-active --quiet shipyard; then
  echo "  ✔ Shipyard is running."
else
  echo "  !! Shipyard did not start. See: sudo journalctl -u shipyard -n 50"
fi
echo "  Dashboard:  https://$DASHBOARD_HOST"
echo "  Apps:       https://<name>.$APPS_DOMAIN"
if [ -n "${NEW_PASSWORD:-}" ]; then
  echo "  Password:   $NEW_PASSWORD   (also saved in $APP_DIR/.env; change it there any time)"
fi
echo

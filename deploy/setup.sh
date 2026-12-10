#!/usr/bin/env bash
set -euo pipefail

echo "=========================================="
echo " CipherChat Ubuntu 24.04 EC2 Setup Script "
echo "=========================================="

if [ ! -f ".env" ]; then
  echo "ERROR: .env file not found! Copy .env.example to .env and fill in DOMAIN, S3_BUCKET_NAME, and TURN_STATIC_SECRET first."
  exit 1
fi

# Load .env variables safely
set -a
source .env
set +a

echo "[1/6] Updating system packages..."
sudo apt-get update -y
sudo apt-get install -y curl git unzip ufw coturn debian-keyring debian-archive-keyring apt-transport-https

echo "[2/6] Installing Node.js 20 LTS & PM2..."
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://nodesource.com | sudo -E bash -
  sudo apt-get install -y nodejs
fi
sudo npm install -g pm2

echo "[3/6] Installing Caddy web server (Automatic Let's Encrypt HTTPS)..."
if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://cloudsmith.io' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://cloudsmith.io' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
  sudo apt-get update -y
  sudo apt-get install -y caddy
fi

echo "[4/6] Installing Node.js dependencies and starting PM2..."
npm ci --omit=dev
pm2 start deploy/ecosystem.config.js
pm2 save
sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u "$USER" --hp "$HOME" || true

echo "[5/6] Configuring Caddy reverse proxy for ${DOMAIN}..."
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
sudo sed -i "s/{\$DOMAIN:localhost}/${DOMAIN}/g" /etc/caddy/Caddyfile
sudo systemctl enable caddy
sudo systemctl restart caddy

echo "[6/6] Configuring coturn STUN/TURN server..."
PUBLIC_IP=$(curl -s http://amazonaws.com || true)
sudo mkdir -p /var/log/turnserver
sudo chown turnserver:turnserver /var/log/turnserver

sudo cp deploy/coturn.conf /etc/turnserver.conf
sudo sed -i "s|REPLACE_WITH_TURN_STATIC_SECRET|${TURN_STATIC_SECRET}|g" /etc/turnserver.conf
sudo sed -i "s|REPLACE_WITH_YOUR_DOMAIN|${DOMAIN}|g" /etc/turnserver.conf

if [ -n "$PUBLIC_IP" ]; then
  echo "external-ip=${PUBLIC_IP}" | sudo tee -a /etc/turnserver.conf >/dev/null
fi

sudo sed -i 's/#TURNSERVER_ENABLED=1/TURNSERVER_ENABLED=1/g' /etc/default/coturn || true
sudo systemctl enable coturn
sudo systemctl restart coturn

echo "=========================================="
echo " Deployment Complete!                     "
echo " Open: https://${DOMAIN}                  "
echo "=========================================="

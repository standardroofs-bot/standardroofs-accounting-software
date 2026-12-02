#!/usr/bin/env bash
set -euo pipefail

# SR-Books Ubuntu 24.04 LTS Bootstrap Script (Hostinger KVM 2 - Mumbai)
# Run once as root on a fresh Ubuntu 24.04 VPS.

if [ "$(id -u)" -ne 0 ]; then
  echo "Please run as root."
  exit 1
fi

echo "==> Setting timezone to Asia/Kolkata"
timedatectl set-timezone Asia/Kolkata

echo "==> Updating system packages & unattended security upgrades"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get upgrade -y
apt-get install -y curl git ufw fail2ban nginx certbot python3-certbot-nginx postgresql-client unattended-upgrades ca-certificates gnupg
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "==> Configuring UFW firewall (22, 80, 443 only)"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "==> Enabling fail2ban"
systemctl enable --now fail2ban

echo "==> Installing Node.js 22 LTS"
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "==> Installing PM2 globally"
npm install -g pm2

echo "==> Creating non-root deploy user & /srv/srbooks directory layout"
if ! id -u deploy >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" deploy
fi
mkdir -p /srv/srbooks/releases /srv/srbooks/shared/logs /srv/srbooks/shared/uploads /srv/srbooks/shared/storage
chown -R deploy:deploy /srv/srbooks

echo "==> Configuring PM2 startup for deploy user"
env PATH="$PATH:/usr/bin" pm2 startup systemd -u deploy --hp /home/deploy || true

echo "==> Bootstrap complete. Next: copy SSH keys to /home/deploy/.ssh/authorized_keys and configure Nginx + .env."

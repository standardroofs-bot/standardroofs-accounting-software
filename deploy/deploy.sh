#!/usr/bin/env bash
set -euo pipefail

# Idempotent Zero-Downtime Release Script for SR-Books
# Usage: bash /srv/srbooks/current/deploy/deploy.sh [git-ref]
# Default ref: main

REPO_URL="${REPO_URL:-https://github.com/Srimani26/standardroof-accounting-software.git}"
GIT_REF="${1:-main}"
BASE_DIR="/srv/srbooks"
RELEASES_DIR="$BASE_DIR/releases"
SHARED_DIR="$BASE_DIR/shared"
CURRENT_LINK="$BASE_DIR/current"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
NEW_RELEASE="$RELEASES_DIR/$TIMESTAMP"
PREV_RELEASE="$(readlink -f "$CURRENT_LINK" 2>/dev/null || true)"

echo "==> Deploying SR-Books ($GIT_REF) to $NEW_RELEASE"
mkdir -p "$RELEASES_DIR" "$SHARED_DIR/logs" "$SHARED_DIR/uploads" "$SHARED_DIR/storage"

git clone --depth 1 --branch "$GIT_REF" "$REPO_URL" "$NEW_RELEASE"

if [ ! -f "$SHARED_DIR/.env" ]; then
  echo "ERROR: $SHARED_DIR/.env is missing!"
  exit 1
fi

ln -sfn "$SHARED_DIR/.env" "$NEW_RELEASE/.env"
rm -rf "$NEW_RELEASE/public/uploads" "$NEW_RELEASE/storage"
ln -sfn "$SHARED_DIR/uploads" "$NEW_RELEASE/public/uploads"
ln -sfn "$SHARED_DIR/storage" "$NEW_RELEASE/storage"

cd "$NEW_RELEASE"
set -a
# shellcheck disable=SC1091
source "$SHARED_DIR/.env"
set +a

echo "==> Installing dependencies & generating Prisma client"
npm ci
npx prisma generate

echo "==> Running Prisma migrations against DIRECT_URL"
DATABASE_URL="${DIRECT_URL:-$DATABASE_URL}" npx prisma migrate deploy

echo "==> Building Next.js standalone bundle"
npm run build
node scripts/copy-standalone-assets.mjs

echo "==> Switching current symlink -> $NEW_RELEASE"
ln -sfn "$NEW_RELEASE" "$CURRENT_LINK"

echo "==> Reloading PM2"
if pm2 describe srbooks-erp >/dev/null 2>&1; then
  pm2 reload "$CURRENT_LINK/deploy/ecosystem.config.cjs" --update-env
else
  pm2 start "$CURRENT_LINK/deploy/ecosystem.config.cjs"
fi
pm2 save

echo "==> Verifying http://127.0.0.1:3000/api/health"
HEALTH_OK=0
for i in $(seq 1 15); do
  CODE="$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/api/health || true)"
  if [ "$CODE" = "200" ]; then
    HEALTH_OK=1
    break
  fi
  sleep 2
done

if [ "$HEALTH_OK" -ne 1 ]; then
  echo "ERROR: Health check failed! Rolling back to $PREV_RELEASE"
  if [ -n "$PREV_RELEASE" ] && [ -d "$PREV_RELEASE" ]; then
    ln -sfn "$PREV_RELEASE" "$CURRENT_LINK"
    pm2 reload "$CURRENT_LINK/deploy/ecosystem.config.cjs" --update-env || true
  fi
  exit 1
fi

echo "==> Health check passed (HTTP 200). Pruning old releases (keeping last 5)..."
ls -1dt "$RELEASES_DIR"/* | tail -n +6 | xargs -r rm -rf
echo "==> Deployment complete!"

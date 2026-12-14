#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-$(pwd)}"
cd "$APP_DIR"

echo "[deploy] Pulling latest code..."
git pull --ff-only

echo "[deploy] Installing dependencies..."
npm ci --include=dev

echo "[deploy] Generating Prisma client..."
npx prisma generate

echo "[deploy] Building Next.js standalone bundle..."
npx next build

echo "[deploy] Ensuring persistent uploads/kyc directory exists (never wiped)..."
mkdir -p "$APP_DIR/uploads/kyc"

echo "[deploy] Refreshing standalone static & public assets (preserving .env* and uploads/)..."
rm -rf .next/standalone/.next/static .next/standalone/public
node scripts/copy-standalone-assets.mjs

echo "[deploy] Restarting PM2 cleanly without orphaned processes..."
pm2 reload ecosystem.config.cjs --update-env || pm2 restart ecosystem.config.cjs --update-env

echo "[deploy] Verifying /api/health and DB connectivity..."
for i in $(seq 1 15); do
  if HEALTH_JSON=$(curl -fsS --max-time 5 http://127.0.0.1:3000/api/health 2>/dev/null); then
    if echo "$HEALTH_JSON" | grep -q '"db":"connected"'; then
      echo "[deploy] Health check passed: $HEALTH_JSON"
      exit 0
    fi
  fi
  sleep 2
done

echo "[deploy] ERROR: /api/health did not report db=connected in time." >&2
exit 1

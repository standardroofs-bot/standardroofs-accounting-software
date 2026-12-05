#!/usr/bin/env bash
set -euo pipefail

git pull --ff-only
npm ci --include=dev
npx prisma generate
npx next build
node scripts/copy-standalone-assets.mjs
pm2 reload ecosystem.config.cjs --update-env

#!/usr/bin/env bash
# Daily PostgreSQL Backup Script for SR-Books VPS (200.97.178.87)
# Reads DIRECT_URL from /opt/sr-books/.env without printing credentials.
#
# Cron example (daily at 02:00 AM IST):
#   0 2 * * * /opt/sr-books/scripts/backup-db.sh >> /var/log/sr-books-backup.log 2>&1
#
# Restore dry-run verification (against a temporary scratch DB):
#   createdb sr_restore_dryrun && gunzip -c /opt/sr-books/backups/db/sr_books_YYYY-MM-DD.sql.gz | psql sr_restore_dryrun && dropdb sr_restore_dryrun

set -euo pipefail

APP_DIR="${APP_DIR:-/opt/sr-books}"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups/db}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date +%F_%H-%M)"
OUT_FILE="$BACKUP_DIR/sr_books_${STAMP}.sql.gz"

mkdir -p "$BACKUP_DIR"

if [ ! -f "$APP_DIR/.env" ]; then
  echo "[ERROR] Missing $APP_DIR/.env" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source "$APP_DIR/.env"
set +a

TARGET_URL="${DIRECT_URL:-${DATABASE_URL:-}}"
if [ -z "$TARGET_URL" ]; then
  echo "[ERROR] DIRECT_URL / DATABASE_URL not set" >&2
  exit 1
fi

echo "[$(date -Is)] Starting pg_dump backup..."
pg_dump "$TARGET_URL" --no-owner --no-acl | gzip -9 > "$OUT_FILE"

SIZE_BYTES=$(wc -c < "$OUT_FILE")
if [ "$SIZE_BYTES" -lt 1024 ]; then
  echo "[ERROR] Backup file unexpectedly small ($SIZE_BYTES bytes)" >&2
  exit 1
fi

echo "[$(date -Is)] Backup written to $OUT_FILE ($SIZE_BYTES bytes)"

find "$BACKUP_DIR" -name "sr_books_*.sql.gz" -type f -mtime +"$RETENTION_DAYS" -delete
echo "[$(date -Is)] Retention cleanup complete (${RETENTION_DAYS}d)."

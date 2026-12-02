#!/usr/bin/env bash
set -euo pipefail

# Nightly 02:00 IST Database Backup to Cloudflare R2 (30-day retention)
# Crontab entry (deploy user):
# 0 2 * * * /srv/srbooks/current/deploy/backup-db.sh

SHARED_DIR="/srv/srbooks/shared"
CURRENT_DIR="/srv/srbooks/current"
LOG_FILE="$SHARED_DIR/logs/backup.log"
mkdir -p "$SHARED_DIR/logs"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S %Z')] $1" | tee -a "$LOG_FILE"
}

if [ ! -f "$SHARED_DIR/.env" ]; then
  log "ERROR: $SHARED_DIR/.env not found."
  exit 1
fi

set -a
# shellcheck disable=SC1091
source "$SHARED_DIR/.env"
set +a

DB_URL="${DIRECT_URL:-${DATABASE_URL:-}}"
if [ -z "$DB_URL" ]; then
  log "ERROR: DIRECT_URL / DATABASE_URL not set."
  exit 1
fi

STAMP="$(date +%Y-%m-%d_%H%M)"
TMP_FILE="/tmp/srbooks-${STAMP}.sql.gz"
R2_KEY="backups/db/srbooks-${STAMP}.sql.gz"

log "Starting pg_dump -> $TMP_FILE"
pg_dump "$DB_URL" --no-owner --no-privileges | gzip -9 > "$TMP_FILE"
SIZE_BYTES="$(stat -c%s "$TMP_FILE")"
log "Dump created ($SIZE_BYTES bytes). Uploading to R2 key: $R2_KEY"

NODE_PATH="$CURRENT_DIR/node_modules" node - "$TMP_FILE" "$R2_KEY" <<'EOF'
const fs = require("fs");
const { S3Client, PutObjectCommand, ListObjectsV2Command, DeleteObjectCommand } = require("@aws-sdk/client-s3");

const [filePath, r2Key] = process.argv.slice(2);
const accountId = process.env.R2_ACCOUNT_ID;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
const bucket = process.env.R2_BUCKET || process.env.R2_BUCKET_NAME || "srbooks-vault";

if (!accountId || !accessKeyId || !secretAccessKey) {
  console.error("Missing R2 credentials in .env");
  process.exit(1);
}

const client = new S3Client({
  region: "auto",
  endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId, secretAccessKey },
});

(async () => {
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: r2Key,
      Body: fs.createReadStream(filePath),
      ContentType: "application/gzip",
    })
  );

  // Prune backups older than 30 days
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const listed = await client.send(
    new ListObjectsV2Command({ Bucket: bucket, Prefix: "backups/db/" })
  );
  let pruned = 0;
  for (const obj of listed.Contents || []) {
    if (obj.Key && obj.LastModified && obj.LastModified.getTime() < cutoff) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: obj.Key }));
      pruned++;
    }
  }
  console.log(`Uploaded ${r2Key}. Pruned ${pruned} old backup(s).`);
})();
EOF

rm -f "$TMP_FILE"
log "Backup complete."

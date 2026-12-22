#!/usr/bin/env bash
# Backup diario de Postgres → Linode Object Storage (vía rclone). Instalar en cron:
#   15 4 * * * /opt/mangiar/deploy/backup.sh >> /var/log/mangiar-backup.log 2>&1
# Restaurar: ver deploy/README.md.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR"
ENV_FILE="deploy/.env"
# shellcheck disable=SC1090
set -a; source "$ENV_FILE"; set +a

BACKUP_DIR="/var/backups/mangiar"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$BACKUP_DIR/mangiar-$STAMP.sql.gz"
mkdir -p "$BACKUP_DIR"

echo "[$(date -u)] Dump → $FILE"
docker compose -f deploy/docker-compose.prod.yml --env-file "$ENV_FILE" exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --format=plain \
  | gzip -9 > "$FILE"

# Un dump vacío o truncado no cuenta como backup.
if [ "$(gzip -cd "$FILE" | head -c 1000 | wc -c)" -lt 1000 ]; then
  echo "ERROR: el dump salió vacío"; rm -f "$FILE"; exit 1
fi

echo "[$(date -u)] Subiendo a ${BACKUP_RCLONE_TARGET}"
rclone copy "$FILE" "$BACKUP_RCLONE_TARGET"

RETENTION="${BACKUP_RETENTION_DAYS:-30}"
rclone delete --min-age "${RETENTION}d" "$BACKUP_RCLONE_TARGET"
find "$BACKUP_DIR" -name 'mangiar-*.sql.gz' -mtime +7 -delete

echo "[$(date -u)] OK"

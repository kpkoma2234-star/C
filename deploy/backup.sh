#!/usr/bin/env bash
# 每日备份：数据库 dump + 环境变量文件，保留 14 天
set -euo pipefail

ENV_FILE="${ENV_FILE:-/etc/asset-platform/api.env}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/asset-platform}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

if [[ $EUID -ne 0 ]]; then
  echo "请用 root 运行（需要读取 /etc/asset-platform/api.env 并写入备份目录）" >&2
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "找不到环境变量文件：$ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

STAMP="$(date +%F_%H%M%S)"
DB_FILE="$BACKUP_DIR/${DB_NAME}_${STAMP}.sql.gz"
ENV_COPY="$BACKUP_DIR/api.env.${STAMP}"

echo "[$(date '+%F %T')] 开始备份数据库 ${DB_NAME}"
mysqldump \
  --single-transaction \
  --quick \
  --no-tablespaces \
  --default-character-set=utf8mb4 \
  -h "${DB_HOST:-127.0.0.1}" \
  -P "${DB_PORT:-3306}" \
  -u "$DB_USER" \
  -p"$DB_PASSWORD" \
  "$DB_NAME" | gzip -9 > "$DB_FILE"

gzip -t "$DB_FILE"

install -m 600 "$ENV_FILE" "$ENV_COPY"

find "$BACKUP_DIR" -maxdepth 1 -name '*.sql.gz' -mtime "+${RETENTION_DAYS}" -delete
find "$BACKUP_DIR" -maxdepth 1 -name 'api.env.*' -mtime "+${RETENTION_DAYS}" -delete

echo "[$(date '+%F %T')] 备份完成：$DB_FILE"
echo "[$(date '+%F %T')] 环境变量副本：$ENV_COPY"
echo "提示：请把备份目录同步到另一台机器或对象存储，避免单机故障。"

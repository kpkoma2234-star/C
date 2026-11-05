#!/usr/bin/env bash
# 固定资产管理平台 —— 阿里云 Ubuntu 22.04/24.04 内测部署脚本
# 仅用于备案前的 http://公网IP:8080 模式；正式 HTTPS 请按 DEPLOY.md 手动切换。
# 使用前请先在本地执行 npm run build，并把整个项目上传到 /opt/asset-platform。
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/asset-platform}"
ENV_DIR="/etc/asset-platform"
ENV_FILE="$ENV_DIR/api.env"
FORCE="${FORCE:-0}"
APP_USER="assetapp"
APP_PORT="3000"
DB_NAME="asset_platform"
DB_APP_USER="fams_app"
DB_MIGRATE_USER="fams_migrate"

if [[ $EUID -ne 0 ]]; then
  echo "请使用 root 运行：sudo bash deploy/install.sh" >&2
  exit 1
fi

if [[ ! -f "$APP_DIR/server/package.json" ]]; then
  echo "找不到 $APP_DIR/server/package.json，请先把项目上传到 $APP_DIR" >&2
  exit 1
fi

if [[ ! -f "$APP_DIR/web/dist/index.html" ]]; then
  echo "找不到前端构建产物 $APP_DIR/web/dist/index.html" >&2
  echo "请先在本地执行：npm --prefix web ci && npm --prefix web run build" >&2
  exit 1
fi

PUBLIC_URL="${PUBLIC_URL:-}"
if [[ -z "$PUBLIC_URL" ]]; then
  read -rp "请输入内测访问地址（例如 http://47.108.214.154:8080）: " PUBLIC_URL
fi

if [[ "$PUBLIC_URL" != http://*:8080 ]]; then
  echo "本脚本只处理备案前内测（http://IP:8080）。" >&2
  echo "正式域名 + HTTPS 请参考 deploy/DEPLOY.md 的「备案后切换」章节。" >&2
  exit 1
fi

if [[ -f "$ENV_FILE" && "$FORCE" != "1" ]]; then
  echo "检测到已有安装：$ENV_FILE" >&2
  echo "重新初始化会重置数据库账号密码并覆盖种子部门名称。" >&2
  echo "如确认要重新初始化，请加 FORCE=1 运行。" >&2
  exit 1
fi

if [[ -f "$APP_DIR/server/.env" ]]; then
  BACKUP_ENV="$APP_DIR/server/.env.uploaded.$(date +%s)"
  mv "$APP_DIR/server/.env" "$BACKUP_ENV"
  echo "已将上传的 server/.env 重命名为 $BACKUP_ENV（生产环境使用 $ENV_FILE）"
fi

echo "==> 安装系统依赖"
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y nginx mysql-server curl ca-certificates gnupg openssl rsync ufw fail2ban

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 20 ]]; then
  echo "==> 安装 Node.js 24 LTS"
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

echo "==> 配置时区与 2G swap"
timedatectl set-timezone Asia/Shanghai || true
if ! swapon --show | grep -q '/swapfile'; then
  if ! fallocate -l 2G /swapfile 2>/dev/null; then
    dd if=/dev/zero of=/swapfile bs=1M count=2048
  fi
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo 'vm.swappiness=10' > /etc/sysctl.d/99-asset-platform.conf
  sysctl -w vm.swappiness=10 >/dev/null
fi

echo "==> 创建运行用户与目录"
id -u "$APP_USER" >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
mkdir -p "$APP_DIR" "$ENV_DIR" /var/backups/asset-platform
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
chmod 755 "$APP_DIR"
chmod 755 "$APP_DIR/web" "$APP_DIR/web/dist"
chmod -R a+rX "$APP_DIR/web/dist"

echo "==> 配置 MySQL 内存参数"
cat > /etc/mysql/mysql.conf.d/asset-platform.cnf <<'EOF'
[mysqld]
bind-address = 127.0.0.1
innodb_buffer_pool_size = 512M
max_connections = 50
local_infile = OFF
EOF
systemctl restart mysql

echo "==> 创建数据库与最小权限账号"
DB_APP_PASS="$(openssl rand -hex 16)"
DB_MIGRATE_PASS="$(openssl rand -hex 16)"
mysql <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '${DB_MIGRATE_USER}'@'localhost' IDENTIFIED BY '${DB_MIGRATE_PASS}';
ALTER USER '${DB_MIGRATE_USER}'@'localhost' IDENTIFIED BY '${DB_MIGRATE_PASS}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_MIGRATE_USER}'@'localhost';
CREATE USER IF NOT EXISTS '${DB_APP_USER}'@'localhost' IDENTIFIED BY '${DB_APP_PASS}';
ALTER USER '${DB_APP_USER}'@'localhost' IDENTIFIED BY '${DB_APP_PASS}';
GRANT SELECT, INSERT, UPDATE, DELETE, LOCK TABLES, SHOW VIEW, TRIGGER, EVENT
  ON \`${DB_NAME}\`.* TO '${DB_APP_USER}'@'localhost';
FLUSH PRIVILEGES;
SQL

mysql "$DB_NAME" < "$APP_DIR/server/db/schema.sql"
mysql "$DB_NAME" < "$APP_DIR/server/db/seed.sql"

echo "==> 写入环境变量"
JWT_SECRET="$(openssl rand -hex 32)"
if [[ -f "$ENV_FILE" ]]; then
  cp "$ENV_FILE" "${ENV_FILE}.bak.$(date +%s)"
fi
cat > "$ENV_FILE" <<EOF
NODE_ENV=production
PORT=${APP_PORT}
TZ=Asia/Shanghai
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=${DB_NAME}
DB_USER=${DB_APP_USER}
DB_PASSWORD=${DB_APP_PASS}
DB_POOL_SIZE=10
JWT_SECRET=${JWT_SECRET}
JWT_TTL_HOURS=8
APP_ORIGIN=${PUBLIC_URL}
PUBLIC_BASE_URL=${PUBLIC_URL}
COOKIE_SECURE=false
ASSET_NO_PREFIX=ZC
IMPORT_MAX_ROWS=5000
LABEL_MAX=300
BCRYPT_ROUNDS=12
EOF
chmod 600 "$ENV_FILE"
chown root:root "$ENV_FILE"

echo "==> 安装后端依赖"
systemctl stop asset-platform 2>/dev/null || true
sudo -u "$APP_USER" -H npm --prefix "$APP_DIR/server" ci --omit=dev

echo "==> 创建初始管理员"
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
ADMIN_OUTPUT="$(cd "$APP_DIR/server" && node scripts/create-admin.js --username admin 2>&1 || true)"
printf '%s\n' "$ADMIN_OUTPUT" | tee /root/asset-platform-admin.txt
chmod 600 /root/asset-platform-admin.txt

echo "==> 安装 systemd 服务"
install -m 644 "$APP_DIR/deploy/asset-platform.service" /etc/systemd/system/asset-platform.service
systemctl daemon-reload
systemctl enable asset-platform
systemctl restart asset-platform
sleep 1
systemctl --no-pager --lines=20 status asset-platform || true

echo "==> 安装 nginx 内测配置"
install -m 644 "$APP_DIR/deploy/nginx-interim.conf" /etc/nginx/sites-available/asset-platform.conf
ln -sfn /etc/nginx/sites-available/asset-platform.conf /etc/nginx/sites-enabled/asset-platform.conf

# 部分阿里云镜像禁用 IPv6，默认站点绑定 [::]:80 会让 nginx 启动失败
rm -f /etc/nginx/sites-enabled/default

nginx -t
systemctl enable nginx
systemctl restart nginx
sleep 1
if ! systemctl is-active --quiet nginx; then
  echo "nginx 启动失败，最近日志：" >&2
  journalctl -u nginx -n 30 --no-pager >&2 || true
  exit 1
fi

echo "==> 配置防火墙"
ufw allow 22/tcp
ufw allow 8080/tcp
ufw --force enable

echo "==> 安装每日备份脚本"
chmod +x "$APP_DIR/deploy/backup.sh"
cat > /etc/cron.d/asset-platform-backup <<CRON
15 2 * * * root flock -n /var/lock/asset-platform-backup.lock $APP_DIR/deploy/backup.sh >> /var/log/asset-platform-backup.log 2>&1
CRON
chmod 644 /etc/cron.d/asset-platform-backup

echo
echo "=================================================================="
echo "部署完成"
echo "访问地址：$PUBLIC_URL"
echo "管理员账号：见 /root/asset-platform-admin.txt（首次登录会强制改密）"
echo "服务状态：systemctl status asset-platform"
echo "接口探活：curl http://127.0.0.1:${APP_PORT}/api/health"
echo "注意：阿里云 ECS 安全组还需要放行 8080 端口。"
echo "=================================================================="

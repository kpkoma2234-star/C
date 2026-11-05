# 部署手册（阿里云 Ubuntu 22.04 / 24.04）

本手册分两个阶段：

- **阶段一（备案前内测）**：`http://公网IP:8080`，不需要域名和证书。
- **阶段二（备案通过后）**：`https://你的域名`，nginx + Let's Encrypt。

> 固定资产系统属于内部管理数据，建议在安全组里限制来源 IP，或至少只对单位网络开放 8080/443。

---

## 0. 部署前准备

### 本地构建前端

服务器只有 2G 内存，Vite 构建容易 OOM，**请在 Windows 本地构建后再上传**：

```bash
npm --prefix web ci
npm --prefix web run build
```

构建产物在 `web/dist/`。

### 上传项目

把整个项目目录（`server/`、`web/dist/`、`deploy/`）上传到服务器 `/opt/asset-platform`。Windows 可用 WinSCP，或：

```bash
# 在本地项目根目录执行（把 user 和 IP 换成你的）
tar -czf asset-platform.tar.gz --exclude=node_modules --exclude='.env' server web/dist deploy README.md docs
scp asset-platform.tar.gz user@公网IP:/tmp/

# 服务器上
sudo mkdir -p /opt/asset-platform
sudo tar -xzf /tmp/asset-platform.tar.gz -C /opt/asset-platform
```

> `web/node_modules`、`server/node_modules` 不要上传，服务器会重新安装生产依赖。

### 阿里云安全组

> 如果你的 SSH 不是 22 端口，请先修改 `deploy/install.sh` 里的 `ufw allow 22/tcp`，或暂时不要启用 ufw，避免把自己锁在服务器外。

在 ECS 控制台放行：

| 端口 | 用途 | 建议来源 |
|---|---|---|
| 22 | SSH | 你的固定 IP |
| 8080 | 内测访问 | 你的 IP 或单位出口 IP |
| 80/443 | 备案后正式访问 | 0.0.0.0/0（备案通过后） |

---

## 1. 阶段一：内测部署

把项目放到 `/opt/asset-platform` 后，执行：

```bash
cd /opt/asset-platform
sudo PUBLIC_URL=http://你的公网IP:8080 bash deploy/install.sh
```

脚本会完成：

1. 安装 nginx、MySQL、Node.js 24 LTS、ufw、fail2ban
2. 创建 2G swap，设置时区
3. 创建系统用户 `assetapp`
4. 建库 `asset_platform`，创建运行账号 `fams_app` 与迁移账号 `fams_migrate`（随机密码）
5. 导入表结构与部门/分类种子数据
6. 写入 `/etc/asset-platform/api.env`（随机 JWT 密钥）
7. 安装生产依赖并启动 systemd 服务
8. 创建初始管理员 `admin`，输出到 `/root/asset-platform-admin.txt`
9. 安装 nginx 8080 配置、每日备份 cron、防火墙规则

部署完成后：

```bash
# 查看初始管理员账号（含随机密码）
sudo cat /root/asset-platform-admin.txt

# 健康检查
curl http://127.0.0.1:3000/api/health
curl -I http://127.0.0.1:8080/

# 服务状态与日志
systemctl status asset-platform
journalctl -u asset-platform -n 100 --no-pager
```

浏览器访问 `http://公网IP:8080`，用 `admin` 登录，系统会强制修改初始密码。

> 内测阶段**不要批量打印二维码标签**：此时二维码里是 `http://IP:8080`，备案后换成域名会失效，需要重新打印。

---

## 2. 阶段二：备案通过后切换 HTTPS

> **如果服务器装有宝塔面板（BT-Panel），不要执行下面的 certbot / `nginx.conf` 步骤。**
> 宝塔自己管理 80/443 的 nginx，直接改会和宝塔冲突；80 端口上已有的 nginx 通常就是宝塔的。
>
> 用宝塔做公网入口的步骤：
>
> 1. 宝塔 → 网站 → 添加站点：填写域名，纯静态，不选 PHP/数据库。
> 2. 站点设置 → 反向代理 → 目标 URL 填 `http://127.0.0.1:8080`，发送域名 `$host`，关闭缓存。
> 3. 站点设置 → SSL → Let's Encrypt，申请证书并开启强制 HTTPS。
> 4. 修改 `/etc/asset-platform/api.env`：
>    - `APP_ORIGIN=https://你的域名`
>    - `PUBLIC_BASE_URL=https://你的域名`
>    - `COOKIE_SECURE=true`
>    然后 `systemctl restart asset-platform`。
> 5. 重新打印二维码标签；在安全组关闭 8080 公网访问。
> 6. 宝塔面板自身端口请限制来源 IP 并使用强密码。
>
> 本系统自带的 nginx 继续监听 8080，作为宝塔反代的后端，不需要占用 80/443。

### 2.1 备案与 DNS

1. 在阿里云 ICP 代备案系统完成备案（域名需实名认证，ECS 需满足备案要求）。
2. 在域名解析里添加 A 记录：`assets.example.com -> 服务器公网IP`。
3. 确认 ECS 安全组已放行 80/443，且域名可以访问到服务器。

### 2.2 申请证书

先放一个临时 HTTP 站点用于 ACME 校验：

```bash
sudo mkdir -p /var/www/html
sudo tee /etc/nginx/sites-available/asset-platform.conf >/dev/null <<'EOF'
server {
    listen 80;
    server_name assets.example.com;
    location /.well-known/acme-challenge/ { root /var/www/html; }
    location / { return 200 "ok"; }
}
EOF
sudo ln -sfn /etc/nginx/sites-available/asset-platform.conf /etc/nginx/sites-enabled/asset-platform.conf
sudo nginx -t && sudo systemctl reload nginx

sudo apt-get install -y certbot
sudo certbot certonly --webroot -w /var/www/html -d assets.example.com \
  --agree-tos -m 你的邮箱@example.com --non-interactive
```

### 2.3 安装正式配置

```bash
# 用真实域名替换占位符
sudo sed 's/__DOMAIN__/assets.example.com/g' \
  /opt/asset-platform/deploy/nginx.conf \
  | sudo tee /etc/nginx/sites-available/asset-platform.conf >/dev/null

sudo nginx -t && sudo systemctl reload nginx
```

### 2.4 更新访问地址并重启后端

```bash
sudo sed -i \
  -e 's#^APP_ORIGIN=.*#APP_ORIGIN=https://assets.example.com#' \
  -e 's#^PUBLIC_BASE_URL=.*#PUBLIC_BASE_URL=https://assets.example.com#' \
  -e 's#^COOKIE_SECURE=.*#COOKIE_SECURE=true#' \
  /etc/asset-platform/api.env
sudo systemctl restart asset-platform
```

### 2.5 证书续期

```bash
# 验证续期流程
sudo certbot renew --dry-run

# 续期后自动重载 nginx
sudo mkdir -p /etc/letsencrypt/renewal-hooks/deploy
sudo tee /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh >/dev/null <<'EOF'
#!/bin/sh
systemctl reload nginx
EOF
sudo chmod +x /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
```

切换完成后：

- 重新登录一次（Cookie 从非 Secure 变为 Secure）。
- 重新生成并打印二维码标签。
- 在安全组里关闭 8080 端口。
- 确认 `https://域名/api/health` 返回 `{"code":0,...}`。

---

## 3. 手动部署（脚本失败时）

### 3.1 系统依赖

```bash
sudo apt-get update
sudo apt-get install -y nginx mysql-server curl ca-certificates gnupg ufw fail2ban
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v   # 应 >= v24
```

### 3.2 swap 与时区

```bash
sudo fallocate -l 2G /swapfile || sudo dd if=/dev/zero of=/swapfile bs=1M count=2048
sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-asset-platform.conf
sudo sysctl --system
sudo timedatectl set-timezone Asia/Shanghai
```

### 3.3 MySQL 与数据库

```bash
sudo tee /etc/mysql/mysql.conf.d/asset-platform.cnf >/dev/null <<'EOF'
[mysqld]
bind-address = 127.0.0.1
innodb_buffer_pool_size = 512M
max_connections = 50
local_infile = OFF
EOF
sudo systemctl restart mysql

sudo mysql
```

> 如果你的 MySQL root 使用密码认证，`mysql` 命令需要加 `-p`。

在 MySQL 中执行（把两个密码换成随机值，`openssl rand -hex 16`）：

```sql
CREATE DATABASE asset_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'fams_migrate'@'localhost' IDENTIFIED BY '迁移密码';
GRANT ALL PRIVILEGES ON asset_platform.* TO 'fams_migrate'@'localhost';
CREATE USER 'fams_app'@'localhost' IDENTIFIED BY '运行密码';
GRANT SELECT, INSERT, UPDATE, DELETE, LOCK TABLES, SHOW VIEW, TRIGGER, EVENT
  ON asset_platform.* TO 'fams_app'@'localhost';
FLUSH PRIVILEGES;
```

导入表结构：

```bash
sudo mysql asset_platform < /opt/asset-platform/server/db/schema.sql
sudo mysql asset_platform < /opt/asset-platform/server/db/seed.sql
```

### 3.4 环境变量

```bash
sudo mkdir -p /etc/asset-platform
sudo tee /etc/asset-platform/api.env >/dev/null <<'EOF'
NODE_ENV=production
PORT=3000
TZ=Asia/Shanghai
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=asset_platform
DB_USER=fams_app
DB_PASSWORD=运行密码
DB_POOL_SIZE=10
JWT_SECRET=替换为 openssl rand -hex 32 的输出
JWT_TTL_HOURS=8
APP_ORIGIN=http://你的公网IP:8080
PUBLIC_BASE_URL=http://你的公网IP:8080
COOKIE_SECURE=false
ASSET_NO_PREFIX=ZC
IMPORT_MAX_ROWS=5000
LABEL_MAX=300
BCRYPT_ROUNDS=12
EOF
sudo chmod 600 /etc/asset-platform/api.env
```

> `APP_ORIGIN` 必须与浏览器地址完全一致（协议、域名、端口）。不一致会导致登录 Cookie 或 Origin 校验失败。

### 3.5 安装后端依赖、创建管理员

```bash
sudo useradd --system --home /opt/asset-platform --shell /usr/sbin/nologin assetapp || true
sudo chown -R assetapp:assetapp /opt/asset-platform
sudo -u assetapp -H npm --prefix /opt/asset-platform/server ci --omit=dev

cd /opt/asset-platform/server
sudo bash -c 'set -a; . /etc/asset-platform/api.env; set +a; node scripts/create-admin.js --username admin' \
  | sudo tee /root/asset-platform-admin.txt
sudo chmod 600 /root/asset-platform-admin.txt
```

### 3.6 systemd 与 nginx

```bash
sudo install -m 644 /opt/asset-platform/deploy/asset-platform.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now asset-platform
sudo systemctl status asset-platform --no-pager

sudo install -m 644 /opt/asset-platform/deploy/nginx-interim.conf /etc/nginx/sites-available/asset-platform.conf
sudo ln -sfn /etc/nginx/sites-available/asset-platform.conf /etc/nginx/sites-enabled/asset-platform.conf
sudo nginx -t && sudo systemctl reload nginx

sudo ufw allow 22/tcp
sudo ufw allow 8080/tcp
sudo ufw --force enable
```

---

## 4. 备份与恢复

### 每日备份

`install.sh` 已安装 cron：

```
15 2 * * * root flock -n /var/lock/asset-platform-backup.lock /opt/asset-platform/deploy/backup.sh >> /var/log/asset-platform-backup.log 2>&1
```

备份内容：

- `/var/backups/asset-platform/asset_platform_*.sql.gz`（数据库，保留 14 天）
- `/var/backups/asset-platform/api.env.*`（环境变量副本）

建议再用 `rclone`/`rsync` 把备份同步到另一台机器或对象存储。

### 恢复演练

```bash
sudo systemctl stop asset-platform
sudo mysql -e "DROP DATABASE asset_platform"
sudo mysql -e "CREATE DATABASE asset_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci"
gunzip -c /var/backups/asset-platform/asset_platform_YYYY-MM-DD_HHMMSS.sql.gz \
  | sudo mysql asset_platform
sudo systemctl start asset-platform
curl http://127.0.0.1:3000/api/health
```

> 每季度至少做一次恢复演练。备份文件不能只放在同一块云盘上。

---

## 5. 升级与回滚

### 升级

```bash
# 本地：构建前端
npm --prefix web ci && npm --prefix web run build

# 备份
sudo /opt/asset-platform/deploy/backup.sh

# 上传新的 web/dist 与 server 源码（不要覆盖 /etc/asset-platform/api.env）
scp -r web/dist server user@公网IP:/tmp/asset-platform-update/

# 服务器：保留上一版本，再替换
sudo cp -r /opt/asset-platform/web/dist /opt/asset-platform/web/dist.bak.$(date +%s)
sudo rsync -a --delete /tmp/asset-platform-update/server/ /opt/asset-platform/server/
sudo rsync -a --delete /tmp/asset-platform-update/dist/ /opt/asset-platform/web/dist/
sudo -u assetapp -H npm --prefix /opt/asset-platform/server ci --omit=dev
sudo systemctl restart asset-platform
```

### 回滚

```bash
# 停服务，恢复上一版 dist，重新安装上一版 server（如有备份）
sudo systemctl stop asset-platform
sudo rm -rf /opt/asset-platform/web/dist
sudo mv /opt/asset-platform/web/dist.bak.时间戳 /opt/asset-platform/web/dist
sudo systemctl start asset-platform
```

数据库结构变更必须向前兼容；删除列/表前先确认新版本已经稳定运行。

---

## 6. 运维检查清单

- [ ] `curl http://127.0.0.1:3000/api/health` 返回 200
- [ ] `systemctl status asset-platform` 为 active (running)
- [ ] `journalctl -u asset-platform -n 100` 无持续报错
- [ ] nginx `error.log` 无 502/504
- [ ] 磁盘使用率 < 80%，备份目录有新增文件
- [ ] 证书到期时间 > 30 天（`certbot certificates`）
- [ ] 管理员账号无共享，离职人员已禁用
- [ ] 每季度做一次恢复演练
- [ ] 安全组只放行必要端口

---

## 7. 常见问题

**nginx 启动失败 / 8080 打不开**
先看日志：

```bash
sudo journalctl -u nginx -n 50 --no-pager
```

- `bind() to [::]:80 failed`：阿里云部分镜像禁用了 IPv6，默认站点绑定 IPv6 失败。
- `bind() to 0.0.0.0:80 failed (98: Address already in use)`：80 端口已被 Apache、另一个 nginx 或其他站点占用。

内测阶段本系统只监听 8080，删除 nginx 默认站点即可启动，不影响占用 80 的现有服务：

```bash
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reset-failed nginx
sudo systemctl enable nginx
sudo systemctl restart nginx
```

> 正式切换 HTTPS 前，80/443 必须由本系统使用；如果 80 已被其他服务占用，需要先停掉或改由现有 Web 服务器反代，否则 certbot 和域名访问会冲突。

**502 Bad Gateway**
后端没起来或数据库连不上。看 `journalctl -u asset-platform -n 100`，确认 `/etc/asset-platform/api.env` 里的数据库密码与 MySQL 用户一致。

**登录后立即跳回登录页**
`APP_ORIGIN` 与实际访问地址不一致，或 HTTPS 下 `COOKIE_SECURE` 仍为 `false`。改为完全一致的地址后重启后端；浏览器清除该站点 Cookie 再试。

**上传 Excel 返回 413**
nginx `client_max_body_size` 或后端 5MB 限制。文件不能超过 5MB、5000 行。

**导入日期差一天**
Excel 里请把日期列设为文本 `YYYY-MM-DD`，不要用自定义日期格式。

**二维码扫出来是旧地址**
二维码内容由 `PUBLIC_BASE_URL` / 当前访问域名生成。切换域名后需重新打印标签。

**2G 内存偶尔 OOM**
确认 swap 已启用、Node 限制 512M、MySQL `innodb_buffer_pool_size=512M`，不要在服务器上构建前端。

**账号被锁定**
同一 IP 15 分钟内失败 10 次会临时限流。等待 15 分钟，或让超级管理员重置密码。

**忘记管理员密码**
```bash
sudo bash -c 'set -a; . /etc/asset-platform/api.env; set +a; \
  cd /opt/asset-platform/server && node scripts/create-admin.js --username admin --reset'
```
会生成新的临时密码并强制下次登录修改。

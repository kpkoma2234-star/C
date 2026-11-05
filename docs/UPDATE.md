# 后续修改与发版指南

## 1. 环境分工

| 位置 | 内容 |
|---|---|
| 本地 `C:\Users\juli\Desktop\C` | 源码、开发、构建 |
| 服务器 `/opt/asset-platform/server` | 后端代码 + node_modules |
| 服务器 `/opt/asset-platform/web/dist` | 前端构建产物（nginx 直接托管） |
| 服务器 `/etc/asset-platform/api.env` | 生产环境变量（不要覆盖） |
| systemd 服务 `asset-platform` | 后端进程，改后端后需要重启 |
| 宝塔面板 | 管理 80/443、域名、SSL；不要手动改它的 80 端口配置 |

总原则：

1. **在本地改代码，不在服务器上直接改**；服务器只接收构建产物。
2. **前端在本地构建**，不要在 2G 服务器上跑 `vite build`。
3. **改数据库前先备份**。
4. **不要上传 `server/.env`，不要覆盖 `/etc/asset-platform/api.env`**。
5. 每次发版保留时间戳备份，出问题能回滚。

---

## 2. 只改前端

适用：页面、样式、图表、交互调整。

```bash
# 本地：测试 + 构建
npm --prefix web ci
npm --prefix web run build

# 打包 dist
tar -czf web-dist.tar.gz -C web dist
scp web-dist.tar.gz admin@服务器IP:/tmp/
```

服务器上（admin 用户需要 sudo）：

```bash
sudo apt-get install -y rsync        # 首次需要

sudo rm -rf /tmp/web-dist
sudo mkdir -p /tmp/web-dist
sudo tar -xzf /tmp/web-dist.tar.gz -C /tmp/web-dist

sudo cp -a /opt/asset-platform/web/dist \
  /opt/asset-platform/web/dist.bak.$(date +%F_%H%M%S)

sudo rsync -a --delete /tmp/web-dist/dist/ /opt/asset-platform/web/dist/
sudo chmod -R a+rX /opt/asset-platform/web/dist
```

前端是静态文件，**不需要重启后端**。浏览器 `Ctrl+F5` 强刷即可。

---

## 3. 只改后端

适用：接口、校验、业务逻辑、SQL 查询。

```bash
# 本地：测试
npm --prefix server run check
npm --prefix server test

# 打包后端源码（不带 node_modules）
tar -czf server-src.tar.gz --exclude=node_modules --exclude='.env' server
scp server-src.tar.gz admin@服务器IP:/tmp/
```

服务器上：

```bash
sudo rm -rf /tmp/server-src
sudo mkdir -p /tmp/server-src
sudo tar -xzf /tmp/server-src.tar.gz -C /tmp/server-src

# 备份当前后端代码
sudo mkdir -p /var/backups/asset-platform
sudo tar -czf /var/backups/asset-platform/server_$(date +%F_%H%M%S).tar.gz \
  -C /opt/asset-platform server --exclude=node_modules

sudo systemctl stop asset-platform

sudo rsync -a --delete --exclude=node_modules --exclude=.env \
  /tmp/server-src/server/ /opt/asset-platform/server/

sudo chown -R assetapp:assetapp /opt/asset-platform/server

# 只有 package.json / package-lock.json 变化时才需要
sudo -u assetapp -H npm --prefix /opt/asset-platform/server ci --omit=dev

sudo systemctl start asset-platform
curl -s http://127.0.0.1:3000/api/health; echo
sudo systemctl status asset-platform --no-pager
```

---

## 4. 前后端一起改（完整发版）

```bash
# 本地
npm --prefix server run check
npm --prefix server test
npm --prefix web run build

tar -czf release.tar.gz --exclude=node_modules --exclude='.env' \
  server web/dist deploy README.md docs
scp release.tar.gz admin@服务器IP:/tmp/
```

服务器上：

```bash
# 1. 备份数据库
sudo /opt/asset-platform/deploy/backup.sh

# 2. 备份当前代码
sudo tar -czf /var/backups/asset-platform/code_$(date +%F_%H%M%S).tar.gz \
  -C /opt/asset-platform server web/dist deploy --exclude=node_modules

# 3. 解压新版本
sudo rm -rf /tmp/asset-release && sudo mkdir -p /tmp/asset-release
sudo tar -xzf /tmp/release.tar.gz -C /tmp/asset-release

# 4. 停服务、替换
sudo systemctl stop asset-platform

sudo rsync -a --delete --exclude=node_modules --exclude=.env \
  /tmp/asset-release/server/ /opt/asset-platform/server/
sudo rsync -a --delete /tmp/asset-release/web/dist/ /opt/asset-platform/web/dist/
sudo rsync -a /tmp/asset-release/deploy/ /opt/asset-platform/deploy/

sudo chown -R assetapp:assetapp /opt/asset-platform/server /opt/asset-platform/web/dist
sudo chmod -R a+rX /opt/asset-platform/web/dist

# 5. 依赖（package 文件变了才需要）
sudo -u assetapp -H npm --prefix /opt/asset-platform/server ci --omit=dev

# 6. 启动并验证
sudo systemctl start asset-platform
curl -s http://127.0.0.1:3000/api/health; echo
curl -s -o /dev/null -w "web=%{http_code}\n" http://127.0.0.1:8080/
```

最后跑一次冒烟测试：

```bash
sudo bash -c 'set -a; . /etc/asset-platform/api.env; set +a; \
  cd /opt/asset-platform/server; \
  SMOKE_USERNAME=admin SMOKE_PASSWORD=你的密码 node scripts/smoke.js --full'
```

---

## 5. 数据库变更

`schema.sql` 只用于全新安装；已经建好的库再导入它不会修改旧表。任何表结构变更都要单独写 SQL。

### 步骤

1. 先备份：

   ```bash
   sudo /opt/asset-platform/deploy/backup.sh
   ```

2. 写迁移文件，例如 `server/db/migrations/20261101_add_warranty_note.sql`：

   ```sql
   ALTER TABLE assets ADD COLUMN warranty_note VARCHAR(200) NULL AFTER warranty_until;
   ```

3. 在服务器执行：

   ```bash
   sudo mysql asset_platform < /tmp/20261101_add_warranty_note.sql
   ```

   > 如果 MySQL root 已被宝塔接管并改成密码认证，`sudo mysql` 会失效；改用：
   > `mysql -u root -p asset_platform < /tmp/20261101_add_warranty_note.sql`

4. 同步更新 `server/db/schema.sql`，保证以后全新安装时字段一致。

5. 再部署使用新字段的后端代码。

### 原则

- **只做加法**：新增列、加索引、加表最安全。
- 删除/重命名列要分两次发版：先让新代码同时兼容新旧字段，确认稳定后再删旧字段。
- 大表加索引尽量在低峰期；必要时先备份。
- 迁移 SQL 不放在自动执行脚本里，手动执行并记录，避免误跑。

---

## 6. 配置变更

生产配置在 `/etc/asset-platform/api.env`，不在代码目录里。

```bash
sudo nano /etc/asset-platform/api.env
sudo systemctl restart asset-platform
```

常见变更：

| 变量 | 注意 |
|---|---|
| `APP_ORIGIN` / `PUBLIC_BASE_URL` | 必须和浏览器地址完全一致；换域名后二维码要重印 |
| `COOKIE_SECURE` | HTTPS 下为 `true`，HTTP 内测为 `false` |
| `JWT_SECRET` | 更换会让所有已登录会话失效 |
| `IMPORT_MAX_ROWS` | 导入上限 |

> 不要把本地 `server/.env` 上传到服务器；生产只认 `/etc/asset-platform/api.env`。

---

## 7. 回滚

### 只回滚前端

```bash
sudo rm -rf /opt/asset-platform/web/dist
sudo mv /opt/asset-platform/web/dist.bak.时间戳 /opt/asset-platform/web/dist
```

### 回滚后端/完整代码

```bash
sudo systemctl stop asset-platform
sudo tar -xzf /var/backups/asset-platform/code_时间戳.tar.gz -C /opt/asset-platform
sudo chown -R assetapp:assetapp /opt/asset-platform/server
sudo -u assetapp -H npm --prefix /opt/asset-platform/server ci --omit=dev
sudo systemctl start asset-platform
curl -s http://127.0.0.1:3000/api/health; echo
```

### 回滚数据库（谨慎）

只有确认是数据库变更导致的问题才做，且会丢失变更后的新数据：

```bash
sudo systemctl stop asset-platform
sudo mysql -e "DROP DATABASE asset_platform"
sudo mysql -e "CREATE DATABASE asset_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci"
gunzip -c /var/backups/asset-platform/asset_platform_时间戳.sql.gz | sudo mysql asset_platform
sudo systemctl start asset-platform
```

---

## 8. 每次发版检查清单

- [ ] 本地 `npm --prefix server run check && npm --prefix server test`
- [ ] 本地 `npm --prefix web run build`
- [ ] 已运行 `sudo /opt/asset-platform/deploy/backup.sh`
- [ ] 已备份当前代码
- [ ] 数据库迁移已单独执行并确认
- [ ] `curl /api/health` 返回 `code:0`
- [ ] 浏览器能登录，资产列表、导入、盘点至少各点一次
- [ ] `sudo journalctl -u asset-platform -n 50` 无持续报错
- [ ] 保留本次备份至少 7 天

---

## 9. 建议：用 Git 管理代码

当前项目还不是 Git 仓库，建议现在就初始化：

```bash
cd C:\Users\juli\Desktop\C
git init
git add .
git commit -m "init asset platform"
```

`.gitignore` 已经排除了 `node_modules`、`dist`、`.env`。之后每次修改：

```bash
git checkout -b feature/xxx
# 改代码
git add .
git commit -m "feat: xxx"
git checkout main
git merge feature/xxx
git tag v1.1.0
```

服务器只接收构建产物，不参与 Git。

---

## 10. 宝塔与 HTTPS

服务器上 80 端口由宝塔的 nginx 管理。不要执行 `deploy/nginx.conf` 或 certbot 去抢 80/443。

备案后切域名：

1. 宝塔 → 网站 → 添加站点（域名，纯静态）。
2. 站点设置 → 反向代理 → 目标 `http://127.0.0.1:8080`。
3. 宝塔里申请 Let's Encrypt 并开启强制 HTTPS。
4. 修改 `/etc/asset-platform/api.env`：`APP_ORIGIN=https://域名`、`PUBLIC_BASE_URL=https://域名`、`COOKIE_SECURE=true`，重启服务。
5. 重新打印二维码标签。
6. 安全组关闭 8080 公网访问。

---

## 11. 需要更省事时

如果以后发版频繁，可以再加：

- 一个 `deploy/update.sh`，一条命令完成备份、替换、健康检查和回滚；
- 一个本地/测试数据库，先在测试环境验证；
- 简单的 CI（GitHub Actions / Gitee Go）自动构建。

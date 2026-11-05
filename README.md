# 固定资产管理平台

面向单位内部的分部门固定资产台账系统：统一资产编号、部门数据隔离、Excel 批量导入导出、二维码标签和按部门盘点。

- 后端：Node.js 24 + Express 5 + MySQL 8
- 前端：Vue 3 + Vite + Element Plus + Pinia + ECharts
- 部署：nginx + systemd + Let's Encrypt（阿里云 Ubuntu 22.04/24.04）

> 目录里原有的 `1.C++`、`1.c/1.cpp` 是两个无关的 C++ 练习文件，保持原样未改动。

界面采用 **Liquid Glass**（视觉参考 [LGGC-liquid-glass](https://github.com/u7663394/LGGC-liquid-glass)，MIT）：浅色/深色双主题，可在登录页或顶栏一键切换；无色玻璃、透镜边缘、胶囊控件，香槟金作为唯一强调色。

## 界面预览

> 截图使用示例数据，可在登录页或顶栏切换浅色/深色。

| 浅色模式 | 深色模式 |
| --- | --- |
| ![浅色登录](docs/screenshots/login-light.png) | ![深色登录](docs/screenshots/login-dark.png) |
| ![浅色工作台](docs/screenshots/dashboard-light.png) | ![深色工作台](docs/screenshots/dashboard-dark.png) |
| ![浅色资产台账](docs/screenshots/assets-light.png) | ![深色资产台账](docs/screenshots/assets-dark.png) |
| ![浅色移动端](docs/screenshots/dashboard-mobile-light.png) | ![深色移动端](docs/screenshots/dashboard-mobile-dark.png) |

---

## 功能

| 模块 | 说明 |
|---|---|
| 资产台账 | 新增、编辑、软删除、恢复；按编号/名称/规格搜索，按部门、分类、状态筛选 |
| 部门数据隔离 | 超级管理员看全部；部门管理员看本部门及下级；普通员工只读本部门 |
| 统计看板 | 资产总数、原值、预估净值、部门分布、分类占比、状态占比、最近变更 |
| Excel | 模板下载、逐行校验预览、只导入无错误行、按筛选导出 |
| 二维码 | 每个资产一个不可变 `qr_token`，扫码登录后跳转详情；A4 三列标签打印 |
| 资产盘点 | 按部门（含下级）生成快照，逐项核对正常/盘亏/差异，补录盘盈，完成出报告 |
| 审计 | 资产新增、修改、删除、恢复、导入均记录变更前后内容 |

v1 暂不包含：领用/借用审批流、照片附件、企业微信/钉钉扫码、多租户。

---

## 角色与权限

| 操作 | 超级管理员 | 部门管理员 | 普通员工 |
|---|---|---|---|
| 查看资产 | 全部 | 本部门 + 下级 | 本部门 |
| 新增/编辑资产 | ✅ | ✅ 范围内 | ❌ |
| 删除/恢复资产 | ✅ | ❌ | ❌ |
| 导入/导出 | ✅ | ✅ 范围内 | ❌ |
| 盘点创建/核对 | ✅ | ✅ 范围内 | ❌（只读，菜单不显示） |
| 用户管理 | ✅ | 只读本部门及下级 | ❌ |
| 部门/分类管理 | ✅ | ❌ | ❌ |

---

## 目录结构

```
.
├── server/                 # Express API
│   ├── db/schema.sql       # 表结构
│   ├── db/seed.sql         # 部门与分类种子数据
│   ├── scripts/            # 建管理员、语法检查、冒烟测试
│   ├── src/
│   │   ├── middleware/     # 认证、数据范围、校验、限流
│   │   ├── services/       # 资产、Excel、盘点、统计
│   │   ├── routes/         # REST 路由
│   │   ├── validators/     # zod 入参校验
│   │   └── lib/            # 权限过滤、编号、日期、折旧等纯函数
│   └── tests/              # node:test 单元测试（不依赖数据库）
├── web/                    # Vue 3 前端
│   └── src/
│       ├── views/          # 登录、看板、台账、导入、盘点、管理页
│       ├── components/     # 图表卡片、资产表单、二维码标签等
│       ├── stores/         # 认证与基础数据
│       └── api/            # axios 封装
├── deploy/                 # nginx、systemd、安装/备份脚本、部署手册
└── README.md
```

---

## 本地开发

### 环境要求

- Node.js >= 20.19（推荐 24 LTS）
- MySQL 8.0
- npm 11+

### 1. 初始化数据库

```bash
mysql -u root -p -e "CREATE DATABASE asset_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
mysql -u root -p asset_platform < server/db/schema.sql
mysql -u root -p asset_platform < server/db/seed.sql
```

### 2. 启动后端

```bash
cd server
cp .env.example .env
# 编辑 .env：至少修改 DB_USER / DB_PASSWORD / JWT_SECRET
npm ci
npm run create-admin -- --username admin
npm run dev
```

后端默认监听 `127.0.0.1:3000`，接口前缀 `/api`。

### 3. 启动前端

```bash
cd web
npm ci
npm run dev
```

访问 `http://localhost:5173`。Vite 会把 `/api` 代理到 `http://127.0.0.1:3000`。

> 首次登录后系统会强制修改初始密码。

---

## 测试与构建

```bash
# 后端：语法检查 + 纯函数单元测试（不需要数据库）
npm --prefix server run check
npm --prefix server test

# 前端：生产构建
npm --prefix web run build
```

服务器部署后，可跑接口冒烟测试（管理员必须先完成首次改密）。脚本需要数据库连接信息，生产环境先加载 systemd 使用的 env 文件：

```bash
# 基础检查
sudo bash -c 'set -a; . /etc/asset-platform/api.env; set +a; \
  cd /opt/asset-platform/server; \
  SMOKE_USERNAME=admin SMOKE_PASSWORD=你的密码 node scripts/smoke.js'

# 完整流程：会创建并清理临时部门/用户/资产，验证跨部门越权与盘点
sudo bash -c 'set -a; . /etc/asset-platform/api.env; set +a; \
  cd /opt/asset-platform/server; \
  SMOKE_USERNAME=admin SMOKE_PASSWORD=你的密码 node scripts/smoke.js --full'
```

---

## 部署

完整步骤见 [deploy/DEPLOY.md](deploy/DEPLOY.md)，包含：阿里云安全组、备案前 IP:8080 内测、备案后域名 + HTTPS、备份、升级回滚、常见问题。

上线后的日常修改、发版和回滚流程见 [docs/UPDATE.md](docs/UPDATE.md)。

最短路径：

```bash
# 本地构建前端
npm --prefix web ci && npm --prefix web run build

# 上传整个项目到服务器 /opt/asset-platform 后
cd /opt/asset-platform
sudo PUBLIC_URL=http://你的公网IP:8080 bash deploy/install.sh
```

初始管理员账号和随机密码保存在服务器 `/root/asset-platform-admin.txt`。

---

## 主要配置项

环境变量文件：`/etc/asset-platform/api.env`（生产）/ `server/.env`（本地）。

| 变量 | 说明 |
|---|---|
| `DB_*` | MySQL 连接信息。生产使用只具 DML 权限的 `fams_app` |
| `JWT_SECRET` | 会话签名密钥，生产用 `openssl rand -hex 32` |
| `APP_ORIGIN` | 浏览器访问地址，必须完全一致（含端口），用于 Cookie 与 Origin 校验 |
| `PUBLIC_BASE_URL` | 对外访问地址，影响二维码内容 |
| `COOKIE_SECURE` | HTTPS 时设 `true`，HTTP 内测设 `false` |
| `ASSET_NO_PREFIX` | 自动编号前缀，默认 `ZC` |
| `IMPORT_MAX_ROWS` | 单次导入上限，默认 5000 |
| `LABEL_MAX` | 标签单批上限，默认 300 |

---

## 关键设计

**数据隔离**：`lib/scope.js` 用 MySQL 8 递归 CTE 解析部门子树，所有资产/盘点/统计查询统一拼接 `dept_id IN (...)`；写操作再做对象级 `assertInScope`，避免"列表过滤了、按 id 改却越权"。

**认证**：JWT 放在 httpOnly + SameSite=Lax Cookie；每个请求都从数据库加载用户，禁用账号、调整角色/部门立即生效。写接口要求 JSON Content-Type 并校验 Origin，降低 CSRF 风险。

**资产编号与删除**：编号创建后不可修改；软删除时 `deleted_seq` 置为本行 id，唯一键为 `(asset_no, deleted_seq)`，因此活跃编号严格唯一，删除后也可重新创建同编号资产。二维码使用不可变 `qr_token`，编号调整不影响已打印标签。

**Excel 导入**：先预览逐行校验（必填、日期/金额、部门/分类存在且在权限内、编号重复），再在单事务中只写入无错误行；任一行失败整体回滚。

**盘点**：创建任务时按部门子树快照资产；进行中新增资产不自动加入，可补录为盘盈；任务未结束前禁止删除/调拨相关资产；完成时汇总正常/盘亏/差异/盘盈并锁定。

**前端构建**：服务器只有 2G 内存，前端在本地构建后上传 `web/dist`，避免服务器 OOM。

---

## 安全清单

详见 [docs/security-checklist.md](docs/security-checklist.md)。核心几条：

- 生产环境 `JWT_SECRET` 随机且不入库、不进 Git
- 数据库只监听 127.0.0.1，运行账号最小权限
- nginx 只反代 `/api`，不直接暴露 3000/3306
- 登录限流、bcrypt cost 12、首次登录强制改密
- 导出对公式字符做转义，导入限制 5MB/5000 行
- 每日备份 + 定期恢复演练
- 离职人员及时禁用账号（每请求校验账号状态）

---

## 依赖审计说明

- 前端生产依赖：`npm audit --omit=dev` 为 0 个漏洞。
- 后端生产依赖：`exceljs` 间接依赖 `uuid@8`，审计有 2 个 moderate 提示（仅涉及 v3/v5/v6 传入 buffer 的用法）。本项目只使用 ExcelJS 读写工作簿，不触达该路径；未采用 `npm audit fix --force` 降级 ExcelJS 的方案，等待上游升级。

---

## 说明

- 预估净值按分类默认年限直线法估算，仅供管理参考，不作为财务口径。
- 系统按"单单位、多部门"设计；如需多单位隔离，需要新增租户字段并扩展数据范围。
- 资产照片/附件、审批流不在 v1 范围内。

# 数据库迁移

- 文件名：`YYYYMMDD_简短描述.sql`，例如 `20261101_add_warranty_note.sql`
- 执行前必须先备份数据库：
  ```bash
  sudo /opt/asset-platform/deploy/backup.sh
  ```
- 在服务器执行：
  ```bash
  sudo mysql asset_platform < 20261101_add_warranty_note.sql
  ```
  如果 root 已被宝塔接管并改成密码认证，改用：
  ```bash
  mysql -u root -p asset_platform < 20261101_add_warranty_note.sql
  ```
- 同时更新 `server/db/schema.sql`，保证以后全新安装时表结构一致。
- 只做加法（新增列/索引/表）最安全；删除或重命名列分两次发版。
- 本目录不会自动执行，由发版流程手动执行并确认。
- 示例模板见 `_template.sql`。

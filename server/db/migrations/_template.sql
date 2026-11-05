-- 复制本文件并改名为：YYYYMMDD_简短描述.sql
-- 执行前：sudo /opt/asset-platform/deploy/backup.sh
-- 执行：  sudo mysql asset_platform < 文件名.sql
-- 同时更新 server/db/schema.sql

-- 示例（改成你要的变更后取消注释）：
-- ALTER TABLE assets ADD COLUMN warranty_note VARCHAR(200) NULL AFTER warranty_until;

-- 基础数据：部门树与资产分类
-- 管理员账号请用 `npm run create-admin` 创建（不要使用固定默认密码）
SET NAMES utf8mb4;

INSERT INTO departments (id, parent_id, name, code, leader, sort) VALUES
  (1, NULL, '总公司', 'HQ', NULL, 1)
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO departments (id, parent_id, name, code, leader, sort) VALUES
  (2, 1, '行政部', 'ADMIN', NULL, 2),
  (3, 1, '财务部', 'FIN', NULL, 3),
  (4, 1, '信息中心', 'IT', NULL, 4),
  (6, 1, '后勤部', 'LOG', NULL, 5)
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO departments (id, parent_id, name, code, leader, sort) VALUES
  (5, 4, '网络组', 'NET', NULL, 1)
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO asset_categories (id, name, code, default_years, residual_rate, sort) VALUES
  (1, '电子设备', 'ELEC', 5, 0.0500, 1),
  (2, '办公家具', 'FURN', 10, 0.0500, 2),
  (3, '车辆', 'VEH', 8, 0.0500, 3),
  (4, '软件', 'SOFT', 3, 0.0000, 4),
  (5, '其他', 'OTHER', 5, 0.0500, 5)
ON DUPLICATE KEY UPDATE name = VALUES(name);

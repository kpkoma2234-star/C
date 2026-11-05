-- 固定资产管理平台数据库结构（MySQL 8.0+）
-- 执行方式：mysql -u root -p asset_platform < schema.sql
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS departments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  parent_id INT UNSIGNED NULL,
  name VARCHAR(100) NOT NULL,
  code VARCHAR(50) NOT NULL,
  leader VARCHAR(50) NULL,
  sort INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_dept_code (code),
  KEY idx_dept_parent (parent_id),
  CONSTRAINT fk_dept_parent FOREIGN KEY (parent_id) REFERENCES departments (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='部门树';

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(50) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  name VARCHAR(50) NOT NULL,
  phone VARCHAR(30) NULL,
  dept_id INT UNSIGNED NULL,
  role ENUM('SUPER_ADMIN','DEPT_ADMIN','USER') NOT NULL DEFAULT 'USER',
  status TINYINT NOT NULL DEFAULT 1 COMMENT '1启用 0禁用',
  must_change_password TINYINT NOT NULL DEFAULT 1,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_user_username (username),
  KEY idx_user_dept (dept_id),
  KEY idx_user_role (role),
  CONSTRAINT fk_user_dept FOREIGN KEY (dept_id) REFERENCES departments (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='用户';

CREATE TABLE IF NOT EXISTS asset_categories (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(50) NOT NULL,
  code VARCHAR(30) NOT NULL,
  default_years INT NOT NULL DEFAULT 5 COMMENT '默认使用年限',
  residual_rate DECIMAL(5,4) NOT NULL DEFAULT 0.0500 COMMENT '残值率 0-1',
  sort INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_category_name (name),
  UNIQUE KEY uk_category_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='资产分类';

CREATE TABLE IF NOT EXISTS assets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  asset_no VARCHAR(50) NOT NULL,
  qr_token CHAR(32) NOT NULL,
  name VARCHAR(100) NOT NULL,
  category_id INT UNSIGNED NOT NULL,
  spec VARCHAR(200) NULL,
  dept_id INT UNSIGNED NOT NULL,
  location VARCHAR(100) NULL,
  custodian_id INT UNSIGNED NULL,
  status ENUM('IN_STOCK','IN_USE','BORROWED','REPAIR','SCRAPPED') NOT NULL DEFAULT 'IN_STOCK',
  purchase_date DATE NULL,
  price DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  supplier VARCHAR(100) NULL,
  warranty_until DATE NULL,
  remark VARCHAR(500) NULL,
  is_deleted TINYINT NOT NULL DEFAULT 0,
  deleted_seq BIGINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '活跃为0，删除时置为本行id，用于编号唯一约束',
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_asset_no_active (asset_no, deleted_seq),
  UNIQUE KEY uk_asset_qr (qr_token),
  KEY idx_asset_dept (dept_id),
  KEY idx_asset_category (category_id),
  KEY idx_asset_status (status),
  KEY idx_asset_name (name),
  KEY idx_asset_deleted (is_deleted),
  CONSTRAINT fk_asset_category FOREIGN KEY (category_id) REFERENCES asset_categories (id) ON DELETE RESTRICT,
  CONSTRAINT fk_asset_dept FOREIGN KEY (dept_id) REFERENCES departments (id) ON DELETE RESTRICT,
  CONSTRAINT fk_asset_custodian FOREIGN KEY (custodian_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_asset_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='固定资产台账';

CREATE TABLE IF NOT EXISTS asset_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  asset_id BIGINT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NULL,
  action VARCHAR(20) NOT NULL COMMENT 'CREATE/UPDATE/DELETE/RESTORE/IMPORT/STOCKTAKE',
  before_json JSON NULL,
  after_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_log_asset (asset_id, created_at),
  KEY idx_log_time (created_at),
  CONSTRAINT fk_log_asset FOREIGN KEY (asset_id) REFERENCES assets (id) ON DELETE RESTRICT,
  CONSTRAINT fk_log_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='资产变更审计';

CREATE TABLE IF NOT EXISTS stocktakes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  dept_id INT UNSIGNED NOT NULL,
  status ENUM('ONGOING','FINISHED','CANCELLED') NOT NULL DEFAULT 'ONGOING',
  total INT NOT NULL DEFAULT 0,
  checked INT NOT NULL DEFAULT 0,
  created_by INT UNSIGNED NULL,
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_stocktake_dept (dept_id),
  KEY idx_stocktake_status (status),
  CONSTRAINT fk_stocktake_dept FOREIGN KEY (dept_id) REFERENCES departments (id) ON DELETE RESTRICT,
  CONSTRAINT fk_stocktake_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='盘点任务';

CREATE TABLE IF NOT EXISTS stocktake_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  task_id BIGINT UNSIGNED NOT NULL,
  asset_id BIGINT UNSIGNED NOT NULL,
  expected_dept_id INT UNSIGNED NOT NULL,
  expected_location VARCHAR(100) NULL,
  expected_status VARCHAR(20) NULL,
  result ENUM('PENDING','NORMAL','MISSING','DIFF','EXTRA') NOT NULL DEFAULT 'PENDING',
  remark VARCHAR(200) NULL,
  checked_by INT UNSIGNED NULL,
  checked_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_task_asset (task_id, asset_id),
  KEY idx_item_task_result (task_id, result),
  CONSTRAINT fk_item_task FOREIGN KEY (task_id) REFERENCES stocktakes (id) ON DELETE CASCADE,
  CONSTRAINT fk_item_asset FOREIGN KEY (asset_id) REFERENCES assets (id) ON DELETE RESTRICT,
  CONSTRAINT fk_item_dept FOREIGN KEY (expected_dept_id) REFERENCES departments (id) ON DELETE RESTRICT,
  CONSTRAINT fk_item_checker FOREIGN KEY (checked_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='盘点明细快照';

CREATE TABLE IF NOT EXISTS asset_no_sequences (
  year INT NOT NULL,
  seq INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (year)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='资产编号年度流水';

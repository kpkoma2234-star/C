import { config } from '../config.js';

export function formatAssetNo(prefix, year, seq) {
  return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
}

async function allocateBatch(conn, count, prefix) {
  const year = new Date().getFullYear();

  // 确保年度流水行存在，再在事务内用行锁串行化分配
  await conn.query(
    `INSERT INTO asset_no_sequences (year, seq) VALUES (?, 0)
     ON DUPLICATE KEY UPDATE seq = seq`,
    [year],
  );
  const [rows] = await conn.query(
    'SELECT seq FROM asset_no_sequences WHERE year = ? FOR UPDATE',
    [year],
  );
  const current = Number(rows[0]?.seq ?? 0);
  if (!Number.isInteger(current) || current < 0) {
    throw new Error('资产编号流水读取失败');
  }

  const end = current + count;
  await conn.query('UPDATE asset_no_sequences SET seq = ? WHERE year = ?', [end, year]);

  return Array.from({ length: count }, (_, index) =>
    formatAssetNo(prefix, year, current + 1 + index),
  );
}

/**
 * 原子预分配一批资产编号，并跳过已被手工占用的编号。
 * 借助 LAST_INSERT_ID(expr) 在会话级保存流水值，避免并发重复。
 */
export async function allocateAssetNos(conn, count, prefix = config.assetNoPrefix) {
  if (!Number.isInteger(count) || count <= 0) return [];

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidates = await allocateBatch(conn, count, prefix);
    const placeholders = candidates.map(() => '?').join(', ');
    const [rows] = await conn.query(
      `SELECT asset_no FROM assets
        WHERE is_deleted = 0 AND asset_no IN (${placeholders})`,
      candidates,
    );
    if (rows.length === 0) return candidates;
  }
  throw new Error('资产编号生成冲突过多，请重试');
}

export function isValidAssetNo(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 50) return false;
  return /^[A-Za-z0-9_.\-一-龥]+$/.test(trimmed);
}

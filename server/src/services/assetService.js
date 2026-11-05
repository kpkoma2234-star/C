import crypto from 'node:crypto';
import { query, queryOne, withTransaction } from '../db.js';
import { HttpError, conflict } from '../lib/httpError.js';
import { buildDeptFilter, assertInScope, resolveFilterDeptIds } from '../lib/scope.js';
import { allocateAssetNos, isValidAssetNo } from '../lib/assetNo.js';
import { ensureDeptInScope, ensureCategory, ensureActiveUserInScope } from '../lib/entities.js';
import { logAssetChange } from '../lib/audit.js';

const ASSET_SELECT = `
  SELECT a.id, a.asset_no, a.qr_token, a.name, a.category_id, c.name AS category_name,
         a.spec, a.dept_id, d.name AS dept_name, a.location,
         a.custodian_id, u.name AS custodian_name, u.username AS custodian_username,
         a.status, a.purchase_date, a.price, a.supplier, a.warranty_until,
         a.remark, a.is_deleted, a.created_at, a.updated_at
    FROM assets a
    JOIN asset_categories c ON c.id = a.category_id
    JOIN departments d ON d.id = a.dept_id
    LEFT JOIN users u ON u.id = a.custodian_id`;

async function buildAssetWhere(scope, filters, user) {
  const where = [];
  const params = [];

  const includeDeleted = Boolean(filters.include_deleted) && user.role === 'SUPER_ADMIN';
  if (!includeDeleted) where.push('a.is_deleted = 0');

  const scopeFilter = buildDeptFilter(scope, 'a.dept_id');
  where.push(scopeFilter.sql);
  params.push(...scopeFilter.params);

  if (filters.dept_id !== undefined) {
    const ids = await resolveFilterDeptIds(scope, filters.dept_id);
    if (!ids || ids.length === 0) {
      where.push('1 = 0');
    } else {
      where.push(`a.dept_id IN (${ids.map(() => '?').join(', ')})`);
      params.push(...ids);
    }
  }
  if (filters.category_id !== undefined) {
    where.push('a.category_id = ?');
    params.push(filters.category_id);
  }
  if (filters.status !== undefined) {
    where.push('a.status = ?');
    params.push(filters.status);
  }
  if (filters.keyword) {
    const keyword = `%${filters.keyword}%`;
    where.push('(a.asset_no LIKE ? OR a.name LIKE ? OR a.spec LIKE ?)');
    params.push(keyword, keyword, keyword);
  }

  return { where: where.join(' AND '), params, includeDeleted };
}

export async function listAssets(user, scope, filters) {
  const { where, params } = await buildAssetWhere(scope, filters, user);
  const offset = (filters.page - 1) * filters.pageSize;

  const totalRow = await queryOne(
    `SELECT COUNT(*) AS total FROM assets a WHERE ${where}`,
    params,
  );
  const items = await query(
    `${ASSET_SELECT} WHERE ${where} ORDER BY a.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, offset],
  );

  return {
    items,
    total: Number(totalRow?.total ?? 0),
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

export async function listAssetsForExport(user, scope, filters) {
  const { where, params } = await buildAssetWhere(scope, filters, user);
  const totalRow = await queryOne(
    `SELECT COUNT(*) AS total FROM assets a WHERE ${where}`,
    params,
  );
  const total = Number(totalRow?.total ?? 0);
  if (total > 50000) {
    throw new HttpError(400, '导出数据超过 5 万条，请先按部门或分类缩小范围');
  }
  return query(`${ASSET_SELECT} WHERE ${where} ORDER BY a.id DESC LIMIT 50000`, params);
}

async function parseLogs(rows) {
  return rows.map((row) => ({
    ...row,
    before_json: parseJson(row.before_json),
    after_json: parseJson(row.after_json),
  }));
}

function parseJson(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export async function getAssetById(scope, id, user) {
  const asset = await queryOne(`${ASSET_SELECT} WHERE a.id = ?`, [id]);
  if (!asset) throw new HttpError(404, '资产不存在');
  if (asset.is_deleted && user.role !== 'SUPER_ADMIN') {
    throw new HttpError(404, '资产不存在');
  }
  assertInScope(scope, asset.dept_id);
  const logs = await query(
    `SELECT l.id, l.action, l.before_json, l.after_json, l.created_at,
            u.name AS user_name
       FROM asset_logs l
       LEFT JOIN users u ON u.id = l.user_id
      WHERE l.asset_id = ?
      ORDER BY l.id DESC
      LIMIT 50`,
    [id],
  );
  return { ...asset, logs: await parseLogs(logs) };
}

export async function getAssetByToken(scope, token) {
  const asset = await queryOne(`${ASSET_SELECT} WHERE a.qr_token = ? AND a.is_deleted = 0`, [token]);
  if (!asset) throw new HttpError(404, '资产不存在');
  assertInScope(scope, asset.dept_id);
  return asset;
}

export async function createAsset(user, scope, data) {
  await ensureDeptInScope(null, scope, data.dept_id);
  await ensureCategory(null, data.category_id);
  if (data.custodian_id) {
    await ensureActiveUserInScope(null, scope, data.custodian_id);
  }
  if (data.asset_no) {
    if (!isValidAssetNo(data.asset_no)) throw new HttpError(422, '资产编号格式不正确');
    const exists = await queryOne(
      'SELECT id FROM assets WHERE asset_no = ? AND is_deleted = 0 LIMIT 1',
      [data.asset_no],
    );
    if (exists) throw conflict('资产编号已存在');
  }

  return withTransaction(async (conn) => {
    let assetNo = data.asset_no;
    if (!assetNo) {
      const [generated] = await allocateAssetNos(conn, 1);
      assetNo = generated;
    }
    const qrToken = crypto.randomBytes(16).toString('hex');
    const [result] = await conn.query(
      `INSERT INTO assets
        (asset_no, qr_token, name, category_id, spec, dept_id, location, custodian_id,
         status, purchase_date, price, supplier, warranty_until, remark, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        assetNo,
        qrToken,
        data.name,
        data.category_id,
        data.spec ?? null,
        data.dept_id,
        data.location ?? null,
        data.custodian_id ?? null,
        data.status,
        data.purchase_date ?? null,
        data.price,
        data.supplier ?? null,
        data.warranty_until ?? null,
        data.remark ?? null,
        user.id,
      ],
    );
    const assetId = Number(result.insertId);
    await logAssetChange(conn, {
      assetId,
      userId: user.id,
      action: 'CREATE',
      after: { asset_no: assetNo, name: data.name, dept_id: data.dept_id },
    });
    return assetId;
  }).then((id) => getAssetById(scope, id, user));
}

export async function updateAsset(user, scope, id, data) {
  const updatedId = await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM assets WHERE id = ? AND is_deleted = 0 FOR UPDATE', [id]);
    const existing = rows[0];
    if (!existing) throw new HttpError(404, '资产不存在');
    assertInScope(scope, existing.dept_id);

    if (data.asset_no && data.asset_no !== existing.asset_no) {
      throw new HttpError(400, '资产编号创建后不可修改');
    }
    await ensureDeptInScope(conn, scope, data.dept_id);
    await ensureCategory(conn, data.category_id);
    if (data.custodian_id) {
      await ensureActiveUserInScope(conn, scope, data.custodian_id);
    }

    if (Number(data.dept_id) !== Number(existing.dept_id)) {
      const [activeTask] = await conn.query(
        `SELECT s.id, s.name
           FROM stocktake_items si
           JOIN stocktakes s ON s.id = si.task_id
          WHERE si.asset_id = ? AND s.status = 'ONGOING'
          LIMIT 1`,
        [id],
      );
      if (activeTask[0]) {
        throw conflict(`该资产在盘点任务「${activeTask[0].name}」中，暂不能调整部门`);
      }
    }

    await conn.query(
      `UPDATE assets SET
         name = ?, category_id = ?, spec = ?, dept_id = ?, location = ?,
         custodian_id = ?, status = ?, purchase_date = ?, price = ?, supplier = ?,
         warranty_until = ?, remark = ?
       WHERE id = ?`,
      [
        data.name,
        data.category_id,
        data.spec ?? null,
        data.dept_id,
        data.location ?? null,
        data.custodian_id ?? null,
        data.status,
        data.purchase_date ?? null,
        data.price,
        data.supplier ?? null,
        data.warranty_until ?? null,
        data.remark ?? null,
        id,
      ],
    );

    const [afterRows] = await conn.query('SELECT * FROM assets WHERE id = ?', [id]);
    await logAssetChange(conn, {
      assetId: id,
      userId: user.id,
      action: 'UPDATE',
      before: existing,
      after: afterRows[0],
    });
    return id;
  });
  return getAssetById(scope, updatedId, user);
}

export async function deleteAsset(user, scope, id) {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM assets WHERE id = ? AND is_deleted = 0 FOR UPDATE', [id]);
    const existing = rows[0];
    if (!existing) throw new HttpError(404, '资产不存在');
    assertInScope(scope, existing.dept_id);

    const [activeTask] = await conn.query(
      `SELECT s.id, s.name
         FROM stocktake_items si
         JOIN stocktakes s ON s.id = si.task_id
        WHERE si.asset_id = ? AND s.status = 'ONGOING'
        LIMIT 1`,
      [id],
    );
    if (activeTask[0]) {
      throw conflict(`该资产在盘点任务「${activeTask[0].name}」中，暂不能删除`);
    }

    await conn.query('UPDATE assets SET is_deleted = 1, deleted_seq = id WHERE id = ?', [id]);
    await logAssetChange(conn, {
      assetId: id,
      userId: user.id,
      action: 'DELETE',
      before: existing,
    });
  });
}

export async function restoreAsset(user, scope, id) {
  await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM assets WHERE id = ? AND is_deleted = 1 FOR UPDATE', [id]);
    const existing = rows[0];
    if (!existing) throw new HttpError(404, '已删除的资产不存在');
    assertInScope(scope, existing.dept_id);

    const [dup] = await conn.query(
      'SELECT id FROM assets WHERE asset_no = ? AND is_deleted = 0 LIMIT 1',
      [existing.asset_no],
    );
    if (dup[0]) throw conflict('已存在同编号的活跃资产，无法恢复');

    await conn.query('UPDATE assets SET is_deleted = 0, deleted_seq = 0 WHERE id = ?', [id]);
    await logAssetChange(conn, {
      assetId: id,
      userId: user.id,
      action: 'RESTORE',
    });
  });
}

export async function getActiveStocktakeForAsset(conn, assetId) {
  const [rows] = await conn.query(
    `SELECT s.id, s.name
       FROM stocktake_items si
       JOIN stocktakes s ON s.id = si.task_id
      WHERE si.asset_id = ? AND s.status = 'ONGOING'
      LIMIT 1`,
    [assetId],
  );
  return rows[0] ?? null;
}

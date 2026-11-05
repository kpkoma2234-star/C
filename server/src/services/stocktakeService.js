import ExcelJS from 'exceljs';
import { query, queryOne, withTransaction } from '../db.js';
import { HttpError, conflict } from '../lib/httpError.js';
import { buildDeptFilter, assertInScope, resolveFilterDeptIds, getSubtreeIds } from '../lib/scope.js';
import { ensureDeptInScope } from '../lib/entities.js';
import { summarizeStocktake } from '../lib/stocktake.js';
import { escapeFormula } from '../lib/excelSafe.js';
import { STATUS_LABELS } from './excelService.js';

const RESULT_LABELS = {
  PENDING: '未核对',
  NORMAL: '正常',
  MISSING: '盘亏',
  DIFF: '差异',
  EXTRA: '盘盈',
};

const TASK_SELECT = `
  SELECT s.id, s.name, s.dept_id, d.name AS dept_name, s.status, s.total, s.checked,
         s.started_at, s.finished_at, s.created_at,
         u.name AS creator_name
    FROM stocktakes s
    JOIN departments d ON d.id = s.dept_id
    LEFT JOIN users u ON u.id = s.created_by`;

async function loadTask(scope, id, conn = null) {
  const sql = `${TASK_SELECT} WHERE s.id = ?`;
  let task;
  if (conn) {
    const [rows] = await conn.query(sql, [id]);
    task = rows[0];
  } else {
    task = await queryOne(sql, [id]);
  }
  if (!task) throw new HttpError(404, '盘点任务不存在');
  assertInScope(scope, task.dept_id);
  return task;
}

export async function createStocktake(user, scope, data) {
  const taskId = await withTransaction(async (conn) => {
    await ensureDeptInScope(conn, scope, data.dept_id);
    const subtree = await getSubtreeIds(data.dept_id);
    const allowed = scope.isSuper
      ? subtree
      : subtree.filter((deptId) => scope.deptIds.includes(deptId));

    const [taskResult] = await conn.query(
      `INSERT INTO stocktakes (name, dept_id, status, total, created_by)
       VALUES (?, ?, 'ONGOING', 0, ?)`,
      [data.name, data.dept_id, user.id],
    );
    const newTaskId = Number(taskResult.insertId);

    let total = 0;
    if (allowed.length > 0) {
      const placeholders = allowed.map(() => '?').join(', ');
      const [insertResult] = await conn.query(
        `INSERT INTO stocktake_items
           (task_id, asset_id, expected_dept_id, expected_location, expected_status)
         SELECT ?, a.id, a.dept_id, a.location, a.status
           FROM assets a
          WHERE a.is_deleted = 0 AND a.dept_id IN (${placeholders})`,
        [newTaskId, ...allowed],
      );
      total = insertResult.affectedRows;
    }

    await conn.query('UPDATE stocktakes SET total = ? WHERE id = ?', [total, newTaskId]);
    return newTaskId;
  });

  return getStocktakeDetail(scope, taskId, { page: 1, pageSize: 50 });
}

export async function listStocktakes(scope, filters) {
  const where = [];
  const params = [];

  const scopeFilter = buildDeptFilter(scope, 's.dept_id');
  where.push(scopeFilter.sql);
  params.push(...scopeFilter.params);

  if (filters.dept_id !== undefined) {
    const ids = await resolveFilterDeptIds(scope, filters.dept_id);
    if (!ids || ids.length === 0) {
      where.push('1 = 0');
    } else {
      where.push(`s.dept_id IN (${ids.map(() => '?').join(', ')})`);
      params.push(...ids);
    }
  }
  if (filters.status) {
    where.push('s.status = ?');
    params.push(filters.status);
  }
  if (filters.keyword) {
    where.push('s.name LIKE ?');
    params.push(`%${filters.keyword}%`);
  }

  const whereSql = where.join(' AND ');
  const totalRow = await queryOne(
    `SELECT COUNT(*) AS total FROM stocktakes s WHERE ${whereSql}`,
    params,
  );
  const offset = (filters.page - 1) * filters.pageSize;
  const items = await query(
    `${TASK_SELECT} WHERE ${whereSql} ORDER BY s.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, offset],
  );

  return {
    items,
    total: Number(totalRow?.total ?? 0),
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

export async function getStocktakeDetail(scope, id, itemFilters = {}) {
  const task = await loadTask(scope, id);
  const page = itemFilters.page ?? 1;
  const pageSize = itemFilters.pageSize ?? 50;

  const countRows = await query(
    `SELECT si.result, COUNT(*) AS cnt, COALESCE(SUM(a.price), 0) AS value
       FROM stocktake_items si
       JOIN assets a ON a.id = si.asset_id
      WHERE si.task_id = ?
      GROUP BY si.result`,
    [id],
  );

  const counts = { PENDING: 0, NORMAL: 0, MISSING: 0, DIFF: 0, EXTRA: 0 };
  const values = { PENDING: 0, NORMAL: 0, MISSING: 0, DIFF: 0, EXTRA: 0 };
  for (const row of countRows) {
    counts[row.result] = Number(row.cnt);
    values[row.result] = Number(row.value);
  }

  const where = ['si.task_id = ?'];
  const params = [id];
  if (itemFilters.result) {
    where.push('si.result = ?');
    params.push(itemFilters.result);
  }
  if (itemFilters.keyword) {
    const keyword = `%${itemFilters.keyword}%`;
    where.push('(a.asset_no LIKE ? OR a.name LIKE ? OR si.expected_location LIKE ? OR a.location LIKE ?)');
    params.push(keyword, keyword, keyword, keyword);
  }
  const whereSql = where.join(' AND ');

  const totalRow = await queryOne(
    `SELECT COUNT(*) AS total
       FROM stocktake_items si
       JOIN assets a ON a.id = si.asset_id
      WHERE ${whereSql}`,
    params,
  );
  const offset = (page - 1) * pageSize;
  const items = await query(
    `SELECT si.id, si.asset_id, a.asset_no, a.name, a.spec, a.price,
            si.expected_dept_id, ed.name AS expected_dept_name,
            si.expected_location, si.expected_status,
            a.dept_id AS current_dept_id, cd.name AS current_dept_name,
            a.location AS current_location,
            si.result, si.remark, si.checked_at, cu.name AS checked_by_name
       FROM stocktake_items si
       JOIN assets a ON a.id = si.asset_id
       JOIN departments ed ON ed.id = si.expected_dept_id
       JOIN departments cd ON cd.id = a.dept_id
       LEFT JOIN users cu ON cu.id = si.checked_by
      WHERE ${whereSql}
      ORDER BY si.id ASC
      LIMIT ? OFFSET ?`,
    [...params, pageSize, offset],
  );

  return {
    task: {
      ...task,
      counts,
      values,
    },
    items,
    total: Number(totalRow?.total ?? 0),
    page,
    pageSize,
  };
}

async function recomputeChecked(conn, taskId) {
  await conn.query(
    `UPDATE stocktakes s
        SET s.checked = (
          SELECT COUNT(*) FROM stocktake_items si
           WHERE si.task_id = s.id AND si.result <> 'PENDING'
        )
      WHERE s.id = ?`,
    [taskId],
  );
}

export async function updateStocktakeItem(user, scope, taskId, itemId, data) {
  await withTransaction(async (conn) => {
    const task = await loadTask(scope, taskId, conn);
    if (task.status !== 'ONGOING') throw conflict('盘点已完成，不能再修改');

    const [result] = await conn.query(
      `UPDATE stocktake_items
          SET result = ?, remark = ?, checked_by = ?, checked_at = NOW()
        WHERE id = ? AND task_id = ?`,
      [data.result, data.remark ?? null, user.id, itemId, taskId],
    );
    if (result.affectedRows === 0) throw new HttpError(404, '盘点明细不存在');
    await recomputeChecked(conn, taskId);
  });
  return getStocktakeDetail(scope, taskId, { page: 1, pageSize: 50 });
}

export async function addStocktakeExtra(user, scope, taskId, data) {
  await withTransaction(async (conn) => {
    const task = await loadTask(scope, taskId, conn);
    if (task.status !== 'ONGOING') throw conflict('盘点已完成，不能再补录');

    const [assetRows] = await conn.query(
      'SELECT id, asset_no, name, dept_id, location, status, price FROM assets WHERE id = ? AND is_deleted = 0',
      [data.asset_id],
    );
    const asset = assetRows[0];
    if (!asset) throw new HttpError(404, '资产不存在');

    const subtree = await getSubtreeIds(task.dept_id);
    if (!subtree.includes(Number(asset.dept_id))) {
      throw new HttpError(422, '该资产不属于本次盘点的部门范围');
    }

    const [existing] = await conn.query(
      'SELECT id FROM stocktake_items WHERE task_id = ? AND asset_id = ? LIMIT 1',
      [taskId, asset.id],
    );
    if (existing[0]) throw conflict('该资产已在盘点清单中');

    await conn.query(
      `INSERT INTO stocktake_items
         (task_id, asset_id, expected_dept_id, expected_location, expected_status,
          result, remark, checked_by, checked_at)
       VALUES (?, ?, ?, ?, ?, 'EXTRA', ?, ?, NOW())`,
      [
        taskId,
        asset.id,
        asset.dept_id,
        asset.location,
        asset.status,
        data.remark ?? null,
        user.id,
      ],
    );
    await conn.query(
      'UPDATE stocktakes SET total = total + 1, checked = checked + 1 WHERE id = ?',
      [taskId],
    );
  });
  return getStocktakeDetail(scope, taskId, { page: 1, pageSize: 50 });
}

export async function finishStocktake(user, scope, taskId, { force = false } = {}) {
  await withTransaction(async (conn) => {
    const task = await loadTask(scope, taskId, conn);
    if (task.status !== 'ONGOING') throw conflict('盘点任务已经结束');

    const [pendingRows] = await conn.query(
      `SELECT COUNT(*) AS pending FROM stocktake_items WHERE task_id = ? AND result = 'PENDING'`,
      [taskId],
    );
    const pending = Number(pendingRows[0]?.pending ?? 0);

    if (pending > 0 && !force) {
      throw new HttpError(409, `还有 ${pending} 项未核对，确认强制完成吗？`, { pending });
    }
    if (pending > 0 && force) {
      await conn.query(
        `UPDATE stocktake_items
            SET result = 'DIFF', remark = COALESCE(remark, '未核对，强制完成'),
                checked_by = ?, checked_at = NOW()
          WHERE task_id = ? AND result = 'PENDING'`,
        [user.id, taskId],
      );
    }

    await recomputeChecked(conn, taskId);
    await conn.query(
      `UPDATE stocktakes SET status = 'FINISHED', finished_at = NOW() WHERE id = ?`,
      [taskId],
    );
  });
  return getStocktakeDetail(scope, taskId, { page: 1, pageSize: 50 });
}

export async function getStocktakeReport(scope, taskId) {
  const task = await loadTask(scope, taskId);
  const items = await query(
    `SELECT si.id, si.asset_id, a.asset_no, a.name, a.spec, a.price,
            si.expected_dept_id, ed.name AS expected_dept_name,
            si.expected_location, si.expected_status,
            a.dept_id AS current_dept_id, cd.name AS current_dept_name,
            a.location AS current_location,
            si.result, si.remark, si.checked_at, cu.name AS checked_by_name
       FROM stocktake_items si
       JOIN assets a ON a.id = si.asset_id
       JOIN departments ed ON ed.id = si.expected_dept_id
       JOIN departments cd ON cd.id = a.dept_id
       LEFT JOIN users cu ON cu.id = si.checked_by
      WHERE si.task_id = ?
      ORDER BY si.id ASC`,
    [taskId],
  );
  const summary = summarizeStocktake(items);
  const anomalies = items.filter((item) =>
    ['MISSING', 'DIFF', 'EXTRA'].includes(item.result),
  );
  return { task, items, summary, anomalies };
}

export async function deleteStocktake(scope, taskId) {
  await withTransaction(async (conn) => {
    const task = await loadTask(scope, taskId, conn);
    if (task.status !== 'ONGOING') throw conflict('已结束的盘点任务不能删除');
    await conn.query('DELETE FROM stocktakes WHERE id = ?', [taskId]);
  });
}

export async function buildStocktakeWorkbook(report) {
  const { task, items, summary } = report;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '固定资产管理平台';

  const overview = workbook.addWorksheet('盘点概览');
  overview.columns = [
    { key: 'item', header: '项目', width: 22 },
    { key: 'value', header: '值', width: 40 },
  ];
  overview.getRow(1).font = { bold: true };
  const rows = [
    ['盘点名称', escapeFormula(task.name)],
    ['盘点部门', escapeFormula(task.dept_name)],
    ['状态', task.status === 'FINISHED' ? '已完成' : task.status === 'ONGOING' ? '进行中' : '已取消'],
    ['开始时间', task.started_at],
    ['完成时间', task.finished_at ?? ''],
    ['资产总数', summary.total],
    ['已核对', summary.checked],
    ['正常', summary.NORMAL],
    ['盘亏', summary.MISSING],
    ['差异', summary.DIFF],
    ['盘盈', summary.EXTRA],
    ['盘亏原值', summary.missing_value],
    ['差异原值', summary.diff_value],
  ];
  for (const [item, value] of rows) overview.addRow({ item, value });

  const detail = workbook.addWorksheet('盘点明细');
  detail.columns = [
    { key: 'asset_no', header: '资产编号', width: 18 },
    { key: 'name', header: '资产名称', width: 24 },
    { key: 'expected_dept_name', header: '使用部门（快照）', width: 18 },
    { key: 'expected_location', header: '存放地点（快照）', width: 18 },
    { key: 'expected_status', header: '状态（快照）', width: 12 },
    { key: 'price', header: '原值', width: 14 },
    { key: 'result', header: '核对结果', width: 12 },
    { key: 'remark', header: '备注', width: 26 },
    { key: 'checked_by_name', header: '核对人', width: 14 },
    { key: 'checked_at', header: '核对时间', width: 20 },
  ];
  detail.getRow(1).font = { bold: true };
  detail.getColumn('price').numFmt = '#,##0.00';
  for (const item of items) {
    detail.addRow({
      asset_no: escapeFormula(item.asset_no),
      name: escapeFormula(item.name),
      expected_dept_name: escapeFormula(item.expected_dept_name),
      expected_location: escapeFormula(item.expected_location ?? ''),
      expected_status: STATUS_LABELS[item.expected_status] ?? item.expected_status,
      price: Number(item.price) || 0,
      result: RESULT_LABELS[item.result] ?? item.result,
      remark: escapeFormula(item.remark ?? ''),
      checked_by_name: escapeFormula(item.checked_by_name ?? ''),
      checked_at: item.checked_at ?? '',
    });
  }

  return workbook.xlsx.writeBuffer();
}

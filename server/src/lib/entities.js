import { query } from '../db.js';
import { HttpError } from './httpError.js';

async function run(conn, sql, params = []) {
  if (conn) {
    const [rows] = await conn.query(sql, params);
    return rows;
  }
  return query(sql, params);
}

export async function ensureDeptInScope(conn, scope, deptId) {
  const rows = await run(conn, 'SELECT id, name FROM departments WHERE id = ?', [deptId]);
  const dept = rows[0];
  if (!dept) throw new HttpError(422, '部门不存在');
  if (!scope.isSuper && !scope.deptIds.includes(Number(deptId))) {
    throw new HttpError(403, '无权操作该部门');
  }
  return dept;
}

export async function ensureCategory(conn, categoryId) {
  const rows = await run(
    conn,
    'SELECT id, name, default_years, residual_rate FROM asset_categories WHERE id = ?',
    [categoryId],
  );
  const category = rows[0];
  if (!category) throw new HttpError(422, '资产分类不存在');
  return category;
}

export async function ensureActiveUserInScope(conn, scope, userId) {
  const rows = await run(
    conn,
    'SELECT id, username, name, dept_id, status FROM users WHERE id = ?',
    [userId],
  );
  const user = rows[0];
  if (!user || !user.status) throw new HttpError(422, '使用人不存在或已禁用');
  if (!scope.isSuper && !scope.deptIds.includes(Number(user.dept_id))) {
    throw new HttpError(422, '使用人不在当前部门范围内');
  }
  return user;
}

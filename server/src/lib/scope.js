import { query } from '../db.js';
import { HttpError } from './httpError.js';

export const ROLES = Object.freeze({
  SUPER_ADMIN: 'SUPER_ADMIN',
  DEPT_ADMIN: 'DEPT_ADMIN',
  USER: 'USER',
});

/**
 * 返回部门自身及所有下级部门的 id。
 */
export async function getSubtreeIds(deptId) {
  const id = Number(deptId);
  if (!Number.isInteger(id) || id <= 0) return [];
  const rows = await query(
    `WITH RECURSIVE dept_tree AS (
       SELECT id FROM departments WHERE id = ?
       UNION ALL
       SELECT d.id FROM departments d
       JOIN dept_tree t ON d.parent_id = t.id
     )
     SELECT id FROM dept_tree`,
    [id],
  );
  return rows.map((row) => Number(row.id));
}

/**
 * 解析当前用户的数据范围。超级管理员不受部门限制。
 */
export async function resolveScope(user) {
  if (user.role === ROLES.SUPER_ADMIN) {
    return { isSuper: true, deptIds: [] };
  }
  if (!user.dept_id) {
    return { isSuper: false, deptIds: [] };
  }
  return { isSuper: false, deptIds: await getSubtreeIds(user.dept_id) };
}

const SAFE_COLUMN = /^[A-Za-z_][A-Za-z0-9_.]*$/;

/**
 * 统一拼接部门范围条件。column 只能由代码传入，不接受用户输入。
 */
export function buildDeptFilter(scope, column = 'dept_id') {
  const safeColumn = SAFE_COLUMN.test(column) ? column : 'dept_id';
  if (scope?.isSuper) return { sql: '1 = 1', params: [] };
  const ids = Array.isArray(scope?.deptIds) ? scope.deptIds : [];
  if (ids.length === 0) return { sql: '1 = 0', params: [] };
  return {
    sql: `${safeColumn} IN (${ids.map(() => '?').join(', ')})`,
    params: [...ids],
  };
}

export function assertInScope(scope, deptId) {
  if (scope?.isSuper) return;
  const id = Number(deptId);
  if (!Array.isArray(scope?.deptIds) || !scope.deptIds.includes(id)) {
    throw new HttpError(404, '资源不存在');
  }
}

/**
 * 列表筛选时，把用户选中的部门展开为子树，并与用户数据范围求交集。
 * 返回 null 表示不限部门（仅超级管理员且未选择部门时）。
 */
export async function resolveFilterDeptIds(scope, selectedDeptId) {
  if (selectedDeptId === undefined || selectedDeptId === null || selectedDeptId === '') {
    return scope.isSuper ? null : [...scope.deptIds];
  }
  const selected = Number(selectedDeptId);
  if (!Number.isInteger(selected) || selected <= 0) {
    throw new HttpError(422, '部门参数不正确');
  }
  if (!scope.isSuper && !scope.deptIds.includes(selected)) {
    throw new HttpError(403, '无权访问该部门的数据');
  }
  const subtree = await getSubtreeIds(selected);
  if (scope.isSuper) return subtree;
  const allowed = new Set(scope.deptIds);
  return subtree.filter((id) => allowed.has(id));
}

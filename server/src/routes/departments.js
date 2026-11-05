import { Router } from 'express';
import { query, queryOne } from '../db.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { deptSchema, idParamSchema } from '../validators/index.js';
import { buildDeptFilter, getSubtreeIds } from '../lib/scope.js';
import { badRequest, conflict, HttpError } from '../lib/httpError.js';
import { ok } from '../lib/respond.js';

export const departmentsRouter = Router();
departmentsRouter.use(requireAuth, requirePasswordChanged);

departmentsRouter.get('/', async (req, res) => {
  const filter = buildDeptFilter(req.scope, 'd.id');
  const items = await query(
    `SELECT d.id, d.parent_id, d.name, d.code, d.leader, d.sort, d.created_at,
            (SELECT COUNT(*) FROM users u WHERE u.dept_id = d.id) AS user_count,
            (SELECT COUNT(*) FROM assets a WHERE a.dept_id = d.id AND a.is_deleted = 0) AS asset_count
       FROM departments d
      WHERE ${filter.sql}
      ORDER BY d.sort ASC, d.id ASC`,
    filter.params,
  );
  return ok(res, items);
});

departmentsRouter.post(
  '/',
  requireRole('SUPER_ADMIN'),
  validate(deptSchema),
  async (req, res) => {
    const data = req.body;
    if (data.parent_id) {
      const parent = await queryOne('SELECT id FROM departments WHERE id = ?', [data.parent_id]);
      if (!parent) throw new HttpError(422, '上级部门不存在');
    }
    const exists = await queryOne('SELECT id FROM departments WHERE code = ?', [data.code]);
    if (exists) throw conflict('部门编码已存在');

    const result = await query(
      `INSERT INTO departments (parent_id, name, code, leader, sort) VALUES (?, ?, ?, ?, ?)`,
      [data.parent_id ?? null, data.name, data.code, data.leader ?? null, data.sort],
    );
    return ok(res, { id: Number(result.insertId) }, '部门已创建');
  },
);

departmentsRouter.put(
  '/:id',
  requireRole('SUPER_ADMIN'),
  validate(idParamSchema, 'params'),
  validate(deptSchema),
  async (req, res) => {
    const { id } = req.validatedParams;
    const data = req.body;

    const target = await queryOne('SELECT * FROM departments WHERE id = ?', [id]);
    if (!target) throw new HttpError(404, '部门不存在');

    if (data.parent_id) {
      if (Number(data.parent_id) === id) throw badRequest('上级部门不能是自己');
      const parent = await queryOne('SELECT id FROM departments WHERE id = ?', [data.parent_id]);
      if (!parent) throw new HttpError(422, '上级部门不存在');
      const subtree = await getSubtreeIds(id);
      if (subtree.includes(Number(data.parent_id))) {
        throw badRequest('不能把部门移动到自己的下级部门中');
      }
    }

    const duplicate = await queryOne(
      'SELECT id FROM departments WHERE code = ? AND id <> ?',
      [data.code, id],
    );
    if (duplicate) throw conflict('部门编码已存在');

    await query(
      `UPDATE departments SET parent_id = ?, name = ?, code = ?, leader = ?, sort = ? WHERE id = ?`,
      [data.parent_id ?? null, data.name, data.code, data.leader ?? null, data.sort, id],
    );
    return ok(res, null, '部门已更新');
  },
);

departmentsRouter.delete(
  '/:id',
  requireRole('SUPER_ADMIN'),
  validate(idParamSchema, 'params'),
  async (req, res) => {
    const { id } = req.validatedParams;
    const target = await queryOne('SELECT id FROM departments WHERE id = ?', [id]);
    if (!target) throw new HttpError(404, '部门不存在');

    const check = await queryOne(
      `SELECT
         (SELECT COUNT(*) FROM departments WHERE parent_id = ?) AS children,
         (SELECT COUNT(*) FROM users WHERE dept_id = ?) AS users,
         (SELECT COUNT(*) FROM assets WHERE dept_id = ?) AS assets,
         (SELECT COUNT(*) FROM stocktakes WHERE dept_id = ?) AS stocktakes`,
      [id, id, id, id],
    );

    const blockers = [];
    if (Number(check.children) > 0) blockers.push('下级部门');
    if (Number(check.users) > 0) blockers.push('用户');
    if (Number(check.assets) > 0) blockers.push('资产（含已删除）');
    if (Number(check.stocktakes) > 0) blockers.push('盘点任务');

    if (blockers.length > 0) {
      throw conflict(`该部门仍有关联数据：${blockers.join('、')}，无法删除`);
    }

    await query('DELETE FROM departments WHERE id = ?', [id]);
    return ok(res, null, '部门已删除');
  },
);

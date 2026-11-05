import { Router } from 'express';
import { query, queryOne } from '../db.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  idParamSchema,
  userCreateSchema,
  userUpdateSchema,
  userListQuerySchema,
} from '../validators/index.js';
import { buildDeptFilter, resolveFilterDeptIds } from '../lib/scope.js';
import { ensureDeptInScope } from '../lib/entities.js';
import { generatePassword, hashPassword } from '../lib/password.js';
import { badRequest, conflict, HttpError, unprocessable } from '../lib/httpError.js';
import { ok } from '../lib/respond.js';

export const usersRouter = Router();
usersRouter.use(requireAuth, requirePasswordChanged);

usersRouter.get(
  '/',
  requireRole('SUPER_ADMIN', 'DEPT_ADMIN'),
  validate(userListQuerySchema, 'query'),
  async (req, res) => {
    const filters = req.validatedQuery;
    const where = [];
    const params = [];

    const scopeFilter = buildDeptFilter(req.scope, 'u.dept_id');
    where.push(scopeFilter.sql);
    params.push(...scopeFilter.params);

    if (filters.dept_id !== undefined) {
      const ids = await resolveFilterDeptIds(req.scope, filters.dept_id);
      if (!ids || ids.length === 0) {
        where.push('1 = 0');
      } else {
        where.push(`u.dept_id IN (${ids.map(() => '?').join(', ')})`);
        params.push(...ids);
      }
    }
    if (filters.keyword) {
      const keyword = `%${filters.keyword}%`;
      where.push('(u.username LIKE ? OR u.name LIKE ?)');
      params.push(keyword, keyword);
    }
    if (filters.role) {
      where.push('u.role = ?');
      params.push(filters.role);
    }
    if (filters.status !== undefined) {
      where.push('u.status = ?');
      params.push(filters.status);
    }

    const whereSql = where.join(' AND ');
    const totalRow = await queryOne(
      `SELECT COUNT(*) AS total FROM users u WHERE ${whereSql}`,
      params,
    );
    const offset = (filters.page - 1) * filters.pageSize;
    const items = await query(
      `SELECT u.id, u.username, u.name, u.phone, u.dept_id, u.role, u.status,
              u.must_change_password, u.last_login_at, u.created_at,
              d.name AS dept_name
         FROM users u
         LEFT JOIN departments d ON d.id = u.dept_id
        WHERE ${whereSql}
        ORDER BY u.id DESC
        LIMIT ? OFFSET ?`,
      [...params, filters.pageSize, offset],
    );

    return ok(res, {
      items,
      total: Number(totalRow?.total ?? 0),
      page: filters.page,
      pageSize: filters.pageSize,
    });
  },
);

usersRouter.get(
  '/options',
  requireRole('SUPER_ADMIN', 'DEPT_ADMIN'),
  async (req, res) => {
    const scopeFilter = buildDeptFilter(req.scope, 'u.dept_id');
    const items = await query(
      `SELECT u.id, u.username, u.name, u.dept_id, d.name AS dept_name
         FROM users u
         JOIN departments d ON d.id = u.dept_id
        WHERE u.status = 1 AND ${scopeFilter.sql}
        ORDER BY d.sort ASC, u.name ASC`,
      scopeFilter.params,
    );
    return ok(res, items);
  },
);

usersRouter.post(
  '/',
  requireRole('SUPER_ADMIN'),
  validate(userCreateSchema),
  async (req, res) => {
    const data = req.body;
    if (data.role !== 'SUPER_ADMIN' && !data.dept_id) {
      throw unprocessable('部门管理员和普通用户必须指定部门');
    }
    if (data.dept_id) {
      await ensureDeptInScope(null, req.scope, data.dept_id);
    }

    const exists = await queryOne('SELECT id FROM users WHERE username = ?', [data.username]);
    if (exists) throw conflict('用户名已存在');

    const tempPassword = data.password || generatePassword();
    const passwordHash = await hashPassword(tempPassword);

    const [result] = await query(
      `INSERT INTO users (username, password_hash, name, phone, dept_id, role, status, must_change_password)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        data.username,
        passwordHash,
        data.name,
        data.phone ?? null,
        data.dept_id ?? null,
        data.role,
        data.status,
      ],
    );

    return ok(
      res,
      {
        id: Number(result.insertId),
        username: data.username,
        tempPassword: data.password ? null : tempPassword,
      },
      '用户已创建',
    );
  },
);

usersRouter.put(
  '/:id',
  requireRole('SUPER_ADMIN'),
  validate(idParamSchema, 'params'),
  validate(userUpdateSchema),
  async (req, res) => {
    const { id } = req.validatedParams;
    const data = req.body;

    const target = await queryOne('SELECT * FROM users WHERE id = ?', [id]);
    if (!target) throw new HttpError(404, '用户不存在');

    if (target.id === req.user.id) {
      if (data.role !== target.role || data.status !== target.status) {
        throw badRequest('不能修改自己的角色或状态');
      }
    }

    if (
      target.role === 'SUPER_ADMIN' &&
      (data.role !== 'SUPER_ADMIN' || data.status === 0)
    ) {
      const countRow = await queryOne(
        `SELECT COUNT(*) AS total FROM users WHERE role = 'SUPER_ADMIN' AND status = 1`,
      );
      if (Number(countRow?.total ?? 0) <= 1) {
        throw badRequest('系统至少需要保留一个启用的超级管理员');
      }
    }

    if (data.role !== 'SUPER_ADMIN' && !data.dept_id) {
      throw unprocessable('部门管理员和普通用户必须指定部门');
    }
    if (data.dept_id) {
      await ensureDeptInScope(null, req.scope, data.dept_id);
    }

    await query(
      `UPDATE users SET name = ?, phone = ?, dept_id = ?, role = ?, status = ? WHERE id = ?`,
      [data.name, data.phone ?? null, data.dept_id ?? null, data.role, data.status, id],
    );

    return ok(res, null, '用户已更新');
  },
);

usersRouter.delete(
  '/:id',
  requireRole('SUPER_ADMIN'),
  validate(idParamSchema, 'params'),
  async (req, res) => {
    const { id } = req.validatedParams;
    if (id === req.user.id) throw badRequest('不能禁用当前登录账号');

    const target = await queryOne('SELECT * FROM users WHERE id = ?', [id]);
    if (!target) throw new HttpError(404, '用户不存在');

    if (target.role === 'SUPER_ADMIN') {
      const countRow = await queryOne(
        `SELECT COUNT(*) AS total FROM users WHERE role = 'SUPER_ADMIN' AND status = 1`,
      );
      if (Number(countRow?.total ?? 0) <= 1) {
        throw badRequest('系统至少需要保留一个启用的超级管理员');
      }
    }

    await query('UPDATE users SET status = 0 WHERE id = ?', [id]);
    return ok(res, null, '用户已禁用');
  },
);

usersRouter.post(
  '/:id/reset-password',
  requireRole('SUPER_ADMIN'),
  validate(idParamSchema, 'params'),
  async (req, res) => {
    const { id } = req.validatedParams;
    const target = await queryOne('SELECT id, username FROM users WHERE id = ?', [id]);
    if (!target) throw new HttpError(404, '用户不存在');

    const tempPassword = generatePassword();
    const passwordHash = await hashPassword(tempPassword);
    await query(
      'UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?',
      [passwordHash, id],
    );

    return ok(res, { tempPassword }, '密码已重置');
  },
);

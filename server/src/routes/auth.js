import { Router } from 'express';
import { query, queryOne } from '../db.js';
import { validate } from '../middleware/validate.js';
import { loginLimiter } from '../middleware/rateLimit.js';
import {
  requireAuth,
  signToken,
  setSessionCookie,
  clearSessionCookie,
} from '../middleware/auth.js';
import { loginSchema, changePasswordSchema } from '../validators/index.js';
import { verifyPassword, hashPassword } from '../lib/password.js';
import { badRequest, unauthorized } from '../lib/httpError.js';
import { ok } from '../lib/respond.js';

export const authRouter = Router();

authRouter.post('/login', loginLimiter, validate(loginSchema), async (req, res) => {
  const { username, password } = req.body;

  const user = await queryOne(
    `SELECT id, username, password_hash, name, dept_id, role, status,
            must_change_password, last_login_at
       FROM users WHERE username = ?`,
    [username],
  );
  if (!user || !user.status) throw unauthorized('用户名或密码错误');

  const matched = await verifyPassword(password, user.password_hash);
  if (!matched) throw unauthorized('用户名或密码错误');

  await query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);

  const dept = user.dept_id
    ? await queryOne('SELECT name FROM departments WHERE id = ?', [user.dept_id])
    : null;

  setSessionCookie(res, signToken(user));

  return ok(res, {
    id: user.id,
    username: user.username,
    name: user.name,
    dept_id: user.dept_id,
    dept_name: dept?.name ?? null,
    role: user.role,
    last_login_at: user.last_login_at,
    must_change_password: Boolean(user.must_change_password),
  });
});

authRouter.post('/logout', (req, res) => {
  clearSessionCookie(res);
  return ok(res, null, '已退出登录');
});

authRouter.get('/me', requireAuth, (req, res) => {
  return ok(res, {
    ...req.user,
    must_change_password: Boolean(req.user.must_change_password),
  });
});

authRouter.post(
  '/password',
  requireAuth,
  validate(changePasswordSchema),
  async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    const row = await queryOne('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!row) throw unauthorized();

    const matched = await verifyPassword(currentPassword, row.password_hash);
    if (!matched) throw badRequest('当前密码不正确');

    const same = await verifyPassword(newPassword, row.password_hash);
    if (same) throw badRequest('新密码不能与当前密码相同');

    const hash = await hashPassword(newPassword);
    await query(
      'UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?',
      [hash, req.user.id],
    );
    return ok(res, null, '密码已修改');
  },
);

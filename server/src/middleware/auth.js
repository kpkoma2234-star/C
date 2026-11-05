import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { queryOne } from '../db.js';
import { unauthorized, forbidden } from '../lib/httpError.js';
import { resolveScope } from '../lib/scope.js';

export function signToken(user) {
  return jwt.sign({ uid: user.id }, config.jwtSecret, {
    expiresIn: `${config.jwtTtlHours}h`,
    issuer: 'asset-platform',
  });
}

export function setSessionCookie(res, token) {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: config.jwtTtlHours * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
  });
}

/**
 * 校验 Cookie 中的 JWT，并每次都从数据库加载用户。
 * 这样禁用账号、调整部门/角色会立即生效。
 */
export async function requireAuth(req, _res, next) {
  const token = req.cookies?.[config.cookieName];
  if (!token) throw unauthorized();

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { issuer: 'asset-platform' });
  } catch {
    throw unauthorized('登录已过期，请重新登录');
  }

  const user = await queryOne(
    `SELECT u.id, u.username, u.name, u.phone, u.dept_id, u.role, u.status,
            u.must_change_password, u.last_login_at,
            d.name AS dept_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.dept_id
      WHERE u.id = ?`,
    [payload.uid],
  );

  if (!user || !user.status) throw unauthorized('账号不存在或已被禁用');

  req.user = user;
  req.scope = await resolveScope(user);
  next();
}

export function requirePasswordChanged(req, _res, next) {
  if (req.user?.must_change_password) {
    throw forbidden('请先修改初始密码', null, 'PASSWORD_CHANGE_REQUIRED');
  }
  next();
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      throw forbidden('没有操作权限');
    }
    next();
  };
}

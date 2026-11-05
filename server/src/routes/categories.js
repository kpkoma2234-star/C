import { Router } from 'express';
import { query, queryOne } from '../db.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { categorySchema, idParamSchema } from '../validators/index.js';
import { conflict, HttpError } from '../lib/httpError.js';
import { ok } from '../lib/respond.js';

export const categoriesRouter = Router();
categoriesRouter.use(requireAuth, requirePasswordChanged);

categoriesRouter.get('/', async (_req, res) => {
  const items = await query(
    `SELECT c.id, c.name, c.code, c.default_years, c.residual_rate, c.sort, c.created_at,
            (SELECT COUNT(*) FROM assets a WHERE a.category_id = c.id AND a.is_deleted = 0) AS asset_count
       FROM asset_categories c
      ORDER BY c.sort ASC, c.id ASC`,
  );
  return ok(res, items);
});

categoriesRouter.post(
  '/',
  requireRole('SUPER_ADMIN'),
  validate(categorySchema),
  async (req, res) => {
    const data = req.body;
    const duplicate = await queryOne(
      'SELECT id FROM asset_categories WHERE name = ? OR code = ?',
      [data.name, data.code],
    );
    if (duplicate) throw conflict('分类名称或编码已存在');

    const result = await query(
      `INSERT INTO asset_categories (name, code, default_years, residual_rate, sort)
       VALUES (?, ?, ?, ?, ?)`,
      [data.name, data.code, data.default_years, data.residual_rate, data.sort],
    );
    return ok(res, { id: Number(result.insertId) }, '分类已创建');
  },
);

categoriesRouter.put(
  '/:id',
  requireRole('SUPER_ADMIN'),
  validate(idParamSchema, 'params'),
  validate(categorySchema),
  async (req, res) => {
    const { id } = req.validatedParams;
    const data = req.body;

    const target = await queryOne('SELECT id FROM asset_categories WHERE id = ?', [id]);
    if (!target) throw new HttpError(404, '分类不存在');

    const duplicate = await queryOne(
      'SELECT id FROM asset_categories WHERE (name = ? OR code = ?) AND id <> ?',
      [data.name, data.code, id],
    );
    if (duplicate) throw conflict('分类名称或编码已存在');

    await query(
      `UPDATE asset_categories
          SET name = ?, code = ?, default_years = ?, residual_rate = ?, sort = ?
        WHERE id = ?`,
      [data.name, data.code, data.default_years, data.residual_rate, data.sort, id],
    );
    return ok(res, null, '分类已更新');
  },
);

categoriesRouter.delete(
  '/:id',
  requireRole('SUPER_ADMIN'),
  validate(idParamSchema, 'params'),
  async (req, res) => {
    const { id } = req.validatedParams;
    const target = await queryOne('SELECT id FROM asset_categories WHERE id = ?', [id]);
    if (!target) throw new HttpError(404, '分类不存在');

    const assetCount = await queryOne(
      'SELECT COUNT(*) AS total FROM assets WHERE category_id = ?',
      [id],
    );
    if (Number(assetCount?.total ?? 0) > 0) {
      throw conflict('该分类下仍有资产（含已删除），无法删除');
    }

    await query('DELETE FROM asset_categories WHERE id = ?', [id]);
    return ok(res, null, '分类已删除');
  },
);

import { Router } from 'express';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  idParamSchema,
  stocktakeCreateSchema,
  stocktakeListQuerySchema,
  stocktakeItemQuerySchema,
  stocktakeItemParamSchema,
  stocktakeItemUpdateSchema,
  stocktakeExtraSchema,
  stocktakeFinishSchema,
} from '../validators/index.js';
import {
  createStocktake,
  listStocktakes,
  getStocktakeDetail,
  updateStocktakeItem,
  addStocktakeExtra,
  finishStocktake,
  getStocktakeReport,
  deleteStocktake,
  buildStocktakeWorkbook,
} from '../services/stocktakeService.js';
import { sendWorkbook } from '../lib/download.js';
import { todayString } from '../lib/dates.js';
import { ok } from '../lib/respond.js';

export const stocktakesRouter = Router();
stocktakesRouter.use(requireAuth, requirePasswordChanged);

const editorRoles = requireRole('SUPER_ADMIN', 'DEPT_ADMIN');

stocktakesRouter.get(
  '/',
  validate(stocktakeListQuerySchema, 'query'),
  async (req, res) => {
    const data = await listStocktakes(req.scope, req.validatedQuery);
    return ok(res, data);
  },
);

stocktakesRouter.post(
  '/',
  editorRoles,
  validate(stocktakeCreateSchema),
  async (req, res) => {
    const data = await createStocktake(req.user, req.scope, req.body);
    return ok(res, data, '盘点任务已创建');
  },
);

stocktakesRouter.get(
  '/:id',
  validate(idParamSchema, 'params'),
  validate(stocktakeItemQuerySchema, 'query'),
  async (req, res) => {
    const data = await getStocktakeDetail(
      req.scope,
      req.validatedParams.id,
      req.validatedQuery,
    );
    return ok(res, data);
  },
);

stocktakesRouter.put(
  '/:id/items/:itemId',
  editorRoles,
  validate(stocktakeItemParamSchema, 'params'),
  validate(stocktakeItemUpdateSchema),
  async (req, res) => {
    const data = await updateStocktakeItem(
      req.user,
      req.scope,
      req.validatedParams.id,
      req.validatedParams.itemId,
      req.body,
    );
    return ok(res, data, '核对结果已保存');
  },
);

stocktakesRouter.post(
  '/:id/items',
  editorRoles,
  validate(idParamSchema, 'params'),
  validate(stocktakeExtraSchema),
  async (req, res) => {
    const data = await addStocktakeExtra(
      req.user,
      req.scope,
      req.validatedParams.id,
      req.body,
    );
    return ok(res, data, '已补录盘盈资产');
  },
);

stocktakesRouter.post(
  '/:id/finish',
  editorRoles,
  validate(idParamSchema, 'params'),
  validate(stocktakeFinishSchema),
  async (req, res) => {
    const data = await finishStocktake(
      req.user,
      req.scope,
      req.validatedParams.id,
      req.body,
    );
    return ok(res, data, '盘点已完成');
  },
);

stocktakesRouter.get(
  '/:id/report',
  validate(idParamSchema, 'params'),
  async (req, res) => {
    const data = await getStocktakeReport(req.scope, req.validatedParams.id);
    return ok(res, data);
  },
);

stocktakesRouter.get(
  '/:id/export',
  validate(idParamSchema, 'params'),
  async (req, res) => {
    const report = await getStocktakeReport(req.scope, req.validatedParams.id);
    const buffer = await buildStocktakeWorkbook(report);
    sendWorkbook(res, buffer, `盘点报告-${report.task.name}-${todayString()}.xlsx`);
  },
);

stocktakesRouter.delete(
  '/:id',
  editorRoles,
  validate(idParamSchema, 'params'),
  async (req, res) => {
    await deleteStocktake(req.scope, req.validatedParams.id);
    return ok(res, null, '盘点任务已删除');
  },
);

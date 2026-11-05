import { Router } from 'express';
import multer from 'multer';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  assetSchema,
  assetListQuerySchema,
  assetExportQuerySchema,
  idParamSchema,
  tokenParamSchema,
} from '../validators/index.js';
import {
  listAssets,
  listAssetsForExport,
  getAssetById,
  getAssetByToken,
  createAsset,
  updateAsset,
  deleteAsset,
  restoreAsset,
} from '../services/assetService.js';
import {
  buildAssetsWorkbook,
  buildTemplateWorkbook,
  parseAssetWorkbook,
  commitAssetImport,
} from '../services/excelService.js';
import { sendWorkbook } from '../lib/download.js';
import { todayString } from '../lib/dates.js';
import { HttpError, unprocessable } from '../lib/httpError.js';
import { ok } from '../lib/respond.js';

export const assetsRouter = Router();
assetsRouter.use(requireAuth, requirePasswordChanged);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!/\.xlsx$/i.test(file.originalname)) {
      callback(new HttpError(422, '仅支持 .xlsx 格式的 Excel 文件'));
      return;
    }
    callback(null, true);
  },
});

assetsRouter.get(
  '/',
  validate(assetListQuerySchema, 'query'),
  async (req, res) => {
    const data = await listAssets(req.user, req.scope, req.validatedQuery);
    return ok(res, data);
  },
);

assetsRouter.get('/template', async (_req, res) => {
  const buffer = await buildTemplateWorkbook();
  sendWorkbook(res, buffer, '资产台账导入模板.xlsx');
});

assetsRouter.get(
  '/export',
  requireRole('SUPER_ADMIN', 'DEPT_ADMIN'),
  validate(assetExportQuerySchema, 'query'),
  async (req, res) => {
    const assets = await listAssetsForExport(req.user, req.scope, req.validatedQuery);
    const buffer = await buildAssetsWorkbook(assets);
    sendWorkbook(res, buffer, `资产台账-${todayString()}.xlsx`);
  },
);

assetsRouter.post(
  '/import/preview',
  requireRole('SUPER_ADMIN', 'DEPT_ADMIN'),
  upload.single('file'),
  async (req, res) => {
    if (!req.file) throw unprocessable('请选择要上传的 Excel 文件');
    const parsed = await parseAssetWorkbook(req.file.buffer, req.scope);
    return ok(res, {
      totalRows: parsed.totalRows,
      validCount: parsed.validCount,
      errorCount: parsed.errorCount,
      errors: parsed.errors,
      sample: parsed.validRows.slice(0, 5).map((row) => ({
        row: row.row,
        asset_no: row.asset_no,
        name: row.name,
        category_name: row.category_name,
        dept_name: row.dept_name,
        custodian_name: row.custodian_name,
        status: row.status,
        purchase_date: row.purchase_date,
        price: row.price,
      })),
    });
  },
);

assetsRouter.post(
  '/import/commit',
  requireRole('SUPER_ADMIN', 'DEPT_ADMIN'),
  upload.single('file'),
  async (req, res) => {
    if (!req.file) throw unprocessable('请选择要上传的 Excel 文件');
    const result = await commitAssetImport(req.file.buffer, req.user, req.scope);
    return ok(res, result, `成功导入 ${result.imported} 条`);
  },
);

assetsRouter.get(
  '/scan/:token',
  validate(tokenParamSchema, 'params'),
  async (req, res) => {
    const asset = await getAssetByToken(req.scope, req.validatedParams.token);
    return ok(res, asset);
  },
);

assetsRouter.get(
  '/:id',
  validate(idParamSchema, 'params'),
  async (req, res) => {
    const asset = await getAssetById(req.scope, req.validatedParams.id, req.user);
    return ok(res, asset);
  },
);

assetsRouter.post(
  '/',
  requireRole('SUPER_ADMIN', 'DEPT_ADMIN'),
  validate(assetSchema),
  async (req, res) => {
    const asset = await createAsset(req.user, req.scope, req.body);
    return ok(res, asset, '资产已创建');
  },
);

assetsRouter.put(
  '/:id',
  requireRole('SUPER_ADMIN', 'DEPT_ADMIN'),
  validate(idParamSchema, 'params'),
  validate(assetSchema),
  async (req, res) => {
    const asset = await updateAsset(req.user, req.scope, req.validatedParams.id, req.body);
    return ok(res, asset, '资产已更新');
  },
);

assetsRouter.delete(
  '/:id',
  requireRole('SUPER_ADMIN'),
  validate(idParamSchema, 'params'),
  async (req, res) => {
    await deleteAsset(req.user, req.scope, req.validatedParams.id);
    return ok(res, null, '资产已删除');
  },
);

assetsRouter.post(
  '/:id/restore',
  requireRole('SUPER_ADMIN'),
  validate(idParamSchema, 'params'),
  async (req, res) => {
    await restoreAsset(req.user, req.scope, req.validatedParams.id);
    return ok(res, null, '资产已恢复');
  },
);

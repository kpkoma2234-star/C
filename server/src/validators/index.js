import { z } from 'zod';

export const ROLES = ['SUPER_ADMIN', 'DEPT_ADMIN', 'USER'];
export const ASSET_STATUSES = ['IN_STOCK', 'IN_USE', 'BORROWED', 'REPAIR', 'SCRAPPED'];
export const STOCKTAKE_RESULTS = ['PENDING', 'NORMAL', 'MISSING', 'DIFF', 'EXTRA'];

const id = z.coerce.number().int().positive();

export const idParamSchema = z.object({ id });
export const tokenParamSchema = z.object({
  token: z.string().trim().min(8).max(64).regex(/^[a-f0-9]+$/i, '扫码标识不正确'),
});

const nullableText = (max) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null) return null;
      if (typeof value === 'string' && value.trim() === '') return null;
      return value;
    },
    z.string().trim().max(max, `不能超过 ${max} 个字符`).nullable(),
  );

const dateString = z.preprocess(
  (value) => (value === undefined || value === null || value === '' ? null : value),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD')
    .nullable(),
);

const booleanish = z.preprocess(
  (value) => value === true || value === 'true' || value === 1 || value === '1',
  z.boolean(),
);

export const loginSchema = z.object({
  username: z.string().trim().min(1, '请输入用户名').max(50),
  password: z.string().min(1, '请输入密码').max(72),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, '请输入当前密码').max(72),
  newPassword: z
    .string()
    .min(8, '新密码至少 8 位')
    .max(72, '新密码不能超过 72 位')
    .regex(/[A-Za-z]/, '新密码需包含字母')
    .regex(/\d/, '新密码需包含数字'),
});

export const userCreateSchema = z.object({
  username: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_.-]{3,50}$/, '用户名只能包含字母、数字、下划线、点或短横线，3-50 位'),
  password: z.string().min(8, '密码至少 8 位').max(72).optional(),
  name: z.string().trim().min(1, '请输入姓名').max(50),
  phone: nullableText(30),
  dept_id: z.coerce.number().int().positive().nullable().optional(),
  role: z.enum(ROLES).default('USER'),
  status: z.coerce.number().int().min(0).max(1).default(1),
});

export const userUpdateSchema = z.object({
  name: z.string().trim().min(1, '请输入姓名').max(50),
  phone: nullableText(30),
  dept_id: z.coerce.number().int().positive().nullable().optional(),
  role: z.enum(ROLES),
  status: z.coerce.number().int().min(0).max(1),
});

export const userListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  keyword: z.string().trim().max(50).optional().default(''),
  dept_id: z.coerce.number().int().positive().optional(),
  role: z.enum(ROLES).optional(),
  status: z.coerce.number().int().min(0).max(1).optional(),
});

export const deptSchema = z.object({
  name: z.string().trim().min(1, '请输入部门名称').max(100),
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{1,50}$/, '部门编码只能包含字母、数字、下划线或短横线'),
  parent_id: z.coerce.number().int().positive().nullable().optional(),
  leader: nullableText(50),
  sort: z.coerce.number().int().min(0).max(99999).default(0),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, '请输入分类名称').max(50),
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{1,30}$/, '分类编码只能包含字母、数字、下划线或短横线'),
  default_years: z.coerce.number().int().min(1, '使用年限至少 1 年').max(50),
  residual_rate: z.coerce.number().min(0).max(1),
  sort: z.coerce.number().int().min(0).max(99999).default(0),
});

export const assetSchema = z.object({
  asset_no: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z
      .string()
      .trim()
      .min(1)
      .max(50)
      .regex(/^[A-Za-z0-9_.\-一-龥]+$/, '资产编号只能包含中文、字母、数字、下划线、点或短横线')
      .nullable()
      .optional(),
  ),
  name: z.string().trim().min(1, '请输入资产名称').max(100),
  category_id: z.coerce.number().int().positive(),
  spec: nullableText(200),
  dept_id: z.coerce.number().int().positive(),
  location: nullableText(100),
  custodian_id: z.coerce.number().int().positive().nullable().optional(),
  status: z.enum(ASSET_STATUSES).default('IN_STOCK'),
  purchase_date: dateString,
  price: z.preprocess(
    (value) => (value === undefined || value === null || value === '' ? 0 : value),
    z.coerce.number().min(0, '原值不能为负数').max(999999999999.99),
  ),
  supplier: nullableText(100),
  warranty_until: dateString,
  remark: nullableText(500),
});

export const assetListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  keyword: z.string().trim().max(50).optional().default(''),
  dept_id: z.coerce.number().int().positive().optional(),
  category_id: z.coerce.number().int().positive().optional(),
  status: z.enum(ASSET_STATUSES).optional(),
  include_deleted: booleanish.optional().default(false),
});

export const assetExportQuerySchema = assetListQuerySchema.omit({ page: true, pageSize: true });

export const stocktakeCreateSchema = z.object({
  name: z.string().trim().min(1, '请输入盘点名称').max(100),
  dept_id: z.coerce.number().int().positive(),
});

export const stocktakeListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  keyword: z.string().trim().max(50).optional().default(''),
  dept_id: z.coerce.number().int().positive().optional(),
  status: z.enum(['ONGOING', 'FINISHED', 'CANCELLED']).optional(),
});

export const stocktakeItemQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  keyword: z.string().trim().max(50).optional().default(''),
  result: z.enum(STOCKTAKE_RESULTS).optional(),
});

export const stocktakeItemUpdateSchema = z.object({
  result: z.enum(['NORMAL', 'MISSING', 'DIFF']),
  remark: nullableText(200),
});

export const stocktakeItemParamSchema = z.object({
  id,
  itemId: id,
});

export const stocktakeExtraSchema = z.object({
  asset_id: z.coerce.number().int().positive(),
  remark: nullableText(200),
});

export const stocktakeFinishSchema = z.object({
  force: booleanish.optional().default(false),
});

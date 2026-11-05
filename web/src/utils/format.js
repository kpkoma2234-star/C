import dayjs from 'dayjs';

export const STATUS_LABELS = {
  IN_STOCK: '在库',
  IN_USE: '在用',
  BORROWED: '借用',
  REPAIR: '维修',
  SCRAPPED: '报废',
};

export const STATUS_TYPES = {
  IN_STOCK: 'info',
  IN_USE: 'success',
  BORROWED: 'warning',
  REPAIR: 'primary',
  SCRAPPED: 'danger',
};

export const STATUS_ORDER = ['IN_USE', 'IN_STOCK', 'BORROWED', 'REPAIR', 'SCRAPPED'];

export const ROLE_LABELS = {
  SUPER_ADMIN: '超级管理员',
  DEPT_ADMIN: '部门管理员',
  USER: '普通员工',
};

export const RESULT_LABELS = {
  PENDING: '未核对',
  NORMAL: '正常',
  MISSING: '盘亏',
  DIFF: '差异',
  EXTRA: '盘盈',
};

export const RESULT_TYPES = {
  PENDING: 'info',
  NORMAL: 'success',
  MISSING: 'danger',
  DIFF: 'warning',
  EXTRA: 'primary',
};

export const ACTION_LABELS = {
  CREATE: '新增',
  UPDATE: '修改',
  DELETE: '删除',
  RESTORE: '恢复',
  IMPORT: '导入',
  STOCKTAKE: '盘点',
};

export const TASK_STATUS_LABELS = {
  ONGOING: '进行中',
  FINISHED: '已完成',
  CANCELLED: '已取消',
};

export const TASK_STATUS_TYPES = {
  ONGOING: 'warning',
  FINISHED: 'success',
  CANCELLED: 'info',
};

export function formatMoney(value) {
  const number = Number(value) || 0;
  return `¥${number.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function compactMoney(value) {
  const number = Number(value) || 0;
  if (Math.abs(number) >= 100000000) return `${(number / 100000000).toFixed(2)} 亿`;
  if (Math.abs(number) >= 10000) return `${(number / 10000).toFixed(2)} 万`;
  return number.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
}

export function formatDate(value) {
  if (!value) return '-';
  return dayjs(value).format('YYYY-MM-DD');
}

export function formatDateTime(value) {
  if (!value) return '-';
  return dayjs(value).format('YYYY-MM-DD HH:mm');
}

export function formatShortDateTime(value) {
  if (!value) return '-';
  return dayjs(value).format('MM-DD HH:mm');
}

export function buildTree(list, parentId = null) {
  const nodes = list
    .filter((item) => (item.parent_id ?? null) === parentId)
    .map((item) => ({ ...item, children: buildTree(list, item.id) }))
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id);
  return nodes;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function sharePercent(count, total) {
  if (!total) return 0;
  return Math.round((count / total) * 1000) / 10;
}

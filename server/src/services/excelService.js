import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import { config } from '../config.js';
import { query, withTransaction } from '../db.js';
import { HttpError } from '../lib/httpError.js';
import { buildDeptFilter } from '../lib/scope.js';
import { parseFlexibleDate } from '../lib/dates.js';
import { escapeFormula } from '../lib/excelSafe.js';
import { allocateAssetNos, isValidAssetNo } from '../lib/assetNo.js';

export const STATUS_LABELS = Object.freeze({
  IN_STOCK: '在库',
  IN_USE: '在用',
  BORROWED: '借用',
  REPAIR: '维修',
  SCRAPPED: '报废',
});

const LABEL_TO_STATUS = Object.fromEntries(
  Object.entries(STATUS_LABELS).map(([key, label]) => [label, key]),
);

const COLUMNS = [
  { key: 'asset_no', header: '资产编号', width: 18 },
  { key: 'name', header: '资产名称', width: 24 },
  { key: 'category_name', header: '资产分类', width: 14 },
  { key: 'dept_name', header: '使用部门', width: 16 },
  { key: 'dept_code', header: '部门编码（可选）', width: 16 },
  { key: 'spec', header: '规格型号', width: 18 },
  { key: 'location', header: '存放地点', width: 16 },
  { key: 'custodian_username', header: '使用人账号', width: 16 },
  { key: 'status_label', header: '状态', width: 10 },
  { key: 'purchase_date', header: '购入日期', width: 14 },
  { key: 'price', header: '原值', width: 14 },
  { key: 'supplier', header: '供应商', width: 18 },
  { key: 'warranty_until', header: '保修至', width: 14 },
  { key: 'remark', header: '备注', width: 26 },
];

const HEADER_TO_KEY = {
  资产编号: 'asset_no',
  资产名称: 'name',
  资产分类: 'category_name',
  分类名称: 'category_name',
  使用部门: 'dept_name',
  部门名称: 'dept_name',
  '部门编码（可选）': 'dept_code',
  '部门编码(可选)': 'dept_code',
  部门编码: 'dept_code',
  规格型号: 'spec',
  规格: 'spec',
  存放地点: 'location',
  存放位置: 'location',
  使用人账号: 'custodian_username',
  使用人工号: 'custodian_username',
  使用人: 'custodian_username',
  状态: 'status_label',
  购入日期: 'purchase_date',
  购置日期: 'purchase_date',
  原值: 'price',
  金额: 'price',
  供应商: 'supplier',
  保修至: 'warranty_until',
  保修期: 'warranty_until',
  备注: 'remark',
};

function styleHeader(ws) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: 'FF115E59' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F4F1' } };
  row.alignment = { vertical: 'middle' };
  row.height = 24;
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
}

function unwrap(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'object') {
    if ('result' in value) return value.result;
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
    if (typeof value.text === 'string') return value.text;
  }
  return value;
}

function asText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  return String(value).trim();
}

function parsePrice(value) {
  if (value === null || value === undefined || value === '') return { value: 0 };
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return { error: '原值必须是非负数' };
    return { value };
  }
  const text = asText(value).replace(/[,，\s¥￥]/g, '');
  if (!text) return { value: 0 };
  const number = Number(text);
  if (!Number.isFinite(number) || number < 0) return { error: '原值必须是非负数' };
  return { value: number };
}

function parseStatus(value) {
  const text = asText(value);
  if (!text) return { value: 'IN_STOCK' };
  if (LABEL_TO_STATUS[text]) return { value: LABEL_TO_STATUS[text] };
  if (Object.hasOwn(STATUS_LABELS, text)) return { value: text };
  return { error: '状态只能填写：在库、在用、借用、维修、报废' };
}

async function loadLookups(scope) {
  const categories = await query('SELECT id, name FROM asset_categories ORDER BY sort, id');
  const deptWhere = buildDeptFilter(scope, 'id');
  const depts = await query(
    `SELECT id, name, code FROM departments WHERE ${deptWhere.sql} ORDER BY sort, id`,
    deptWhere.params,
  );
  const userWhere = buildDeptFilter(scope, 'dept_id');
  const users = await query(
    `SELECT id, username, name, dept_id FROM users WHERE status = 1 AND ${userWhere.sql}`,
    userWhere.params,
  );

  const categoryByName = new Map();
  for (const category of categories) {
    categoryByName.set(category.name.trim().toLowerCase(), category);
  }

  const deptByName = new Map();
  for (const dept of depts) {
    const key = dept.name.trim().toLowerCase();
    deptByName.set(key, deptByName.has(key) ? null : dept);
  }
  const deptByCode = new Map();
  for (const dept of depts) {
    deptByCode.set(dept.code.trim().toLowerCase(), dept);
  }

  const userByUsername = new Map();
  for (const user of users) {
    userByUsername.set(user.username.toLowerCase(), user);
  }

  return { categoryByName, deptByName, deptByCode, userByUsername };
}

function buildColumnMap(ws) {
  const map = {};
  const row = ws.getRow(1);
  row.eachCell({ includeEmpty: false }, (cell, col) => {
    const text = asText(unwrap(cell.value)).replace(/\s+/g, '');
    const key = HEADER_TO_KEY[text];
    if (key && map[key] === undefined) map[key] = col;
  });
  return map;
}

/**
 * 解析并校验资产导入文件。返回 validRows 与逐行错误，不写入数据库。
 */
export async function parseAssetWorkbook(buffer, scope) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw new HttpError(422, '无法读取 Excel 文件，请确认是 .xlsx 格式');
  }

  const worksheet = workbook.getWorksheet('资产台账') || workbook.worksheets[0];
  if (!worksheet) throw new HttpError(422, 'Excel 中没有工作表');

  const colMap = buildColumnMap(worksheet);
  const missing = ['name', 'category_name'].filter((key) => colMap[key] === undefined);
  if (missing.length) {
    throw new HttpError(422, 'Excel 缺少必需列：资产名称、资产分类');
  }
  if (colMap.dept_name === undefined && colMap.dept_code === undefined) {
    throw new HttpError(422, 'Excel 缺少必需列：使用部门（或部门编码）');
  }

  const { categoryByName, deptByName, deptByCode, userByUsername } = await loadLookups(scope);

  const errors = [];
  let errorCount = 0;
  const addError = (row, field, message) => {
    errorCount += 1;
    if (errors.length < 500) errors.push({ row, field, message });
  };

  const validRows = [];
  const seenNumbers = new Set();
  let totalRows = 0;

  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;

    const mappedCols = Object.values(colMap);
    const isEmpty = mappedCols.every((col) => asText(unwrap(row.getCell(col).value)) === '');
    if (isEmpty) return;

    totalRows += 1;
    if (totalRows > config.importMaxRows) return;

    const rowErrors = [];
    const cell = (key) => (colMap[key] === undefined ? null : unwrap(row.getCell(colMap[key]).value));

    const assetNo = asText(cell('asset_no'));
    const name = asText(cell('name'));
    const categoryName = asText(cell('category_name'));
    const deptCode = asText(cell('dept_code'));
    const deptName = asText(cell('dept_name'));
    const custodianUsername = asText(cell('custodian_username'));

    if (!name) rowErrors.push(['资产名称', '不能为空']);
    if (name.length > 100) rowErrors.push(['资产名称', '不能超过 100 个字符']);
    if (!categoryName) rowErrors.push(['资产分类', '不能为空']);

    let category = null;
    if (categoryName) {
      category = categoryByName.get(categoryName.toLowerCase()) ?? null;
      if (!category) rowErrors.push(['资产分类', `分类「${categoryName}」不存在`]);
    }

    let dept = null;
    if (deptCode) {
      dept = deptByCode.get(deptCode.toLowerCase()) ?? null;
      if (!dept) rowErrors.push(['部门编码', `部门编码「${deptCode}」不存在或不在权限范围`]);
    } else if (deptName) {
      dept = deptByName.get(deptName.toLowerCase()) ?? null;
      if (!dept) {
        rowErrors.push(['使用部门', `部门「${deptName}」不存在、重名或不在权限范围，请改用部门编码`]);
      }
    } else {
      rowErrors.push(['使用部门', '使用部门或部门编码必须填写一项']);
    }

    let custodian = null;
    if (custodianUsername) {
      custodian = userByUsername.get(custodianUsername.toLowerCase()) ?? null;
      if (!custodian) rowErrors.push(['使用人账号', `账号「${custodianUsername}」不存在或不在权限范围`]);
    }

    if (assetNo) {
      if (!isValidAssetNo(assetNo)) {
        rowErrors.push(['资产编号', '只能包含中文、字母、数字、下划线、点或短横线，最长 50 位']);
      } else if (seenNumbers.has(assetNo.toLowerCase())) {
        rowErrors.push(['资产编号', '文件内资产编号重复']);
      } else {
        seenNumbers.add(assetNo.toLowerCase());
      }
    }

    const status = parseStatus(cell('status_label'));
    if (status.error) rowErrors.push(['状态', status.error]);

    const purchaseDate = parseFlexibleDate(cell('purchase_date'));
    if (purchaseDate.error) rowErrors.push(['购入日期', purchaseDate.error]);

    const warrantyUntil = parseFlexibleDate(cell('warranty_until'));
    if (warrantyUntil.error) rowErrors.push(['保修至', warrantyUntil.error]);

    const price = parsePrice(cell('price'));
    if (price.error) rowErrors.push(['原值', price.error]);

    const spec = asText(cell('spec'));
    const location = asText(cell('location'));
    const supplier = asText(cell('supplier'));
    const remark = asText(cell('remark'));

    if (spec.length > 200) rowErrors.push(['规格型号', '不能超过 200 个字符']);
    if (location.length > 100) rowErrors.push(['存放地点', '不能超过 100 个字符']);
    if (supplier.length > 100) rowErrors.push(['供应商', '不能超过 100 个字符']);
    if (remark.length > 500) rowErrors.push(['备注', '不能超过 500 个字符']);

    if (rowErrors.length > 0) {
      for (const [field, message] of rowErrors) addError(rowNumber, field, message);
      return;
    }

    validRows.push({
      row: rowNumber,
      asset_no: assetNo || null,
      name,
      category_id: category.id,
      category_name: category.name,
      dept_name: dept.name,
      custodian_name: custodian?.name ?? null,
      spec: spec || null,
      dept_id: dept.id,
      location: location || null,
      custodian_id: custodian?.id ?? null,
      status: status.value,
      purchase_date: purchaseDate.value,
      price: price.value,
      supplier: supplier || null,
      warranty_until: warrantyUntil.value,
      remark: remark || null,
    });
  });

  if (totalRows > config.importMaxRows) {
    throw new HttpError(422, `单次最多导入 ${config.importMaxRows} 行，当前文件有 ${totalRows} 行`);
  }

  const uniqueNumbers = [...new Set(validRows.map((row) => row.asset_no).filter(Boolean))];
  const duplicateSet = new Set();
  for (let index = 0; index < uniqueNumbers.length; index += 500) {
    const chunk = uniqueNumbers.slice(index, index + 500);
    const existing = await query(
      `SELECT asset_no FROM assets
        WHERE is_deleted = 0 AND asset_no IN (${chunk.map(() => '?').join(', ')})`,
      chunk,
    );
    for (const row of existing) duplicateSet.add(row.asset_no.toLowerCase());
  }

  const stillValid = [];
  for (const row of validRows) {
    if (row.asset_no && duplicateSet.has(row.asset_no.toLowerCase())) {
      addError(row.row, '资产编号', '资产编号已存在');
    } else {
      stillValid.push(row);
    }
  }

  return {
    totalRows,
    validRows: stillValid,
    validCount: stillValid.length,
    errorCount,
    errors,
  };
}

/**
 * 只导入校验通过的行，整体事务；任一行写入失败则全部回滚。
 */
export async function commitAssetImport(buffer, user, scope) {
  const parsed = await parseAssetWorkbook(buffer, scope);
  if (parsed.validRows.length === 0) {
    return {
      imported: 0,
      skipped: parsed.errorCount,
      totalRows: parsed.totalRows,
      errors: parsed.errors,
    };
  }

  const imported = await withTransaction(async (conn) => {
    const needGenerated = parsed.validRows.filter((row) => !row.asset_no).length;
    const generated = needGenerated > 0 ? await allocateAssetNos(conn, needGenerated) : [];
    let generatedIndex = 0;

    for (const row of parsed.validRows) {
      if (!row.asset_no) {
        row.asset_no = generated[generatedIndex];
        generatedIndex += 1;
      }
      row.qr_token = crypto.randomBytes(16).toString('hex');
    }

    const CHUNK_SIZE = 100;
    let count = 0;
    for (let index = 0; index < parsed.validRows.length; index += CHUNK_SIZE) {
      const chunk = parsed.validRows.slice(index, index + CHUNK_SIZE);
      const params = [];
      const placeholders = chunk
        .map((row) => {
          params.push(
            row.asset_no,
            row.qr_token,
            row.name,
            row.category_id,
            row.spec,
            row.dept_id,
            row.location,
            row.custodian_id,
            row.status,
            row.purchase_date,
            row.price,
            row.supplier,
            row.warranty_until,
            row.remark,
            user.id,
          );
          return '(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)';
        })
        .join(', ');

      const [result] = await conn.query(
        `INSERT INTO assets
          (asset_no, qr_token, name, category_id, spec, dept_id, location, custodian_id,
           status, purchase_date, price, supplier, warranty_until, remark, created_by)
         VALUES ${placeholders}`,
        params,
      );

      // 多行 INSERT 的自增 id 不保证连续，按资产编号回查真实 id 再写审计日志
      const numbers = chunk.map((row) => row.asset_no);
      const numberPlaceholders = numbers.map(() => '?').join(', ');
      const [inserted] = await conn.query(
        `SELECT id, asset_no FROM assets
          WHERE is_deleted = 0 AND asset_no IN (${numberPlaceholders})`,
        numbers,
      );
      const idByNumber = new Map(inserted.map((row) => [row.asset_no, Number(row.id)]));

      const logParams = [];
      const logPlaceholders = chunk
        .map((row) => {
          const assetId = idByNumber.get(row.asset_no);
          if (!assetId) throw new Error(`导入后无法定位资产 ${row.asset_no}`);
          logParams.push(
            assetId,
            user.id,
            'IMPORT',
            null,
            JSON.stringify({ asset_no: row.asset_no, name: row.name, dept_id: row.dept_id }),
          );
          return '(?,?,?,?,?)';
        })
        .join(', ');

      await conn.query(
        `INSERT INTO asset_logs (asset_id, user_id, action, before_json, after_json)
         VALUES ${logPlaceholders}`,
        logParams,
      );
      count += chunk.length;
    }
    return count;
  });

  return {
    imported,
    skipped: parsed.errorCount,
    totalRows: parsed.totalRows,
    errors: parsed.errors,
  };
}

export async function buildTemplateWorkbook() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '固定资产管理平台';

  const sheet = workbook.addWorksheet('资产台账');
  sheet.columns = COLUMNS.map(({ key, header, width }) => ({ key, header, width }));
  styleHeader(sheet);
  sheet.getColumn('price').numFmt = '#,##0.00';
  sheet.getColumn('purchase_date').numFmt = 'yyyy-mm-dd';
  sheet.getColumn('warranty_until').numFmt = 'yyyy-mm-dd';

  const tips = workbook.addWorksheet('填写说明');
  tips.columns = [
    { key: 'item', header: '项目', width: 18 },
    { key: 'desc', header: '说明', width: 96 },
  ];
  styleHeader(tips);
  const rows = [
    ['必填列', '资产名称、资产分类、使用部门（或部门编码）'],
    ['资产编号', '留空由系统自动生成；填写时需未被占用，创建后不可修改'],
    ['使用部门', '填写部门名称；若存在同名部门，请使用“部门编码（可选）”列'],
    ['使用人账号', '填写登录账号，可不填；须为启用状态且在当前权限范围内'],
    ['状态', '可填：在库、在用、借用、维修、报废；留空默认为“在库”'],
    ['日期格式', 'YYYY-MM-DD，例如 2026-01-31'],
    ['原值', '非负数字，可带千分位，例如 12,500.00'],
    ['行数限制', `单次最多导入 ${config.importMaxRows} 行`],
    ['导入规则', '有错误的行不会导入；请按预览页提示修正后重新上传'],
  ];
  for (const [item, desc] of rows) tips.addRow({ item, desc });

  return workbook.xlsx.writeBuffer();
}

export async function buildAssetsWorkbook(assets) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '固定资产管理平台';
  const sheet = workbook.addWorksheet('资产台账');

  sheet.columns = COLUMNS.filter((column) => column.key !== 'dept_code').map(
    ({ key, header, width }) => ({ key, header, width }),
  );
  styleHeader(sheet);
  sheet.getColumn('price').numFmt = '#,##0.00';
  sheet.getColumn('purchase_date').numFmt = 'yyyy-mm-dd';
  sheet.getColumn('warranty_until').numFmt = 'yyyy-mm-dd';

  for (const asset of assets) {
    sheet.addRow({
      asset_no: escapeFormula(asset.asset_no),
      name: escapeFormula(asset.name),
      category_name: escapeFormula(asset.category_name),
      dept_name: escapeFormula(asset.dept_name),
      spec: escapeFormula(asset.spec ?? ''),
      location: escapeFormula(asset.location ?? ''),
      custodian_username: escapeFormula(asset.custodian_username ?? ''),
      status_label: STATUS_LABELS[asset.status] ?? asset.status,
      purchase_date: asset.purchase_date ? new Date(`${asset.purchase_date}T00:00:00`) : null,
      price: Number(asset.price) || 0,
      supplier: escapeFormula(asset.supplier ?? ''),
      warranty_until: asset.warranty_until ? new Date(`${asset.warranty_until}T00:00:00`) : null,
      remark: escapeFormula(asset.remark ?? ''),
    });
  }

  return workbook.xlsx.writeBuffer();
}

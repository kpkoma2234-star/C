import { query, queryOne } from '../db.js';
import { buildDeptFilter } from '../lib/scope.js';
import { straightLineNetValue, roundMoney } from '../lib/finance.js';

const STATUSES = ['IN_STOCK', 'IN_USE', 'BORROWED', 'REPAIR', 'SCRAPPED'];

export async function getOverview(scope) {
  const filter = buildDeptFilter(scope, 'dept_id');
  const totalRow = await queryOne(
    `SELECT COUNT(*) AS total_count, COALESCE(SUM(price), 0) AS total_value
       FROM assets
      WHERE is_deleted = 0 AND ${filter.sql}`,
    filter.params,
  );

  const statusRows = await query(
    `SELECT status, COUNT(*) AS cnt, COALESCE(SUM(price), 0) AS value
       FROM assets
      WHERE is_deleted = 0 AND ${filter.sql}
      GROUP BY status`,
    filter.params,
  );

  const depFilter = buildDeptFilter(scope, 'a.dept_id');
  const depRows = await query(
    `SELECT a.price, a.purchase_date, c.default_years, c.residual_rate
       FROM assets a
       JOIN asset_categories c ON c.id = a.category_id
      WHERE a.is_deleted = 0 AND ${depFilter.sql}`,
    depFilter.params,
  );

  const netValue = depRows.reduce(
    (sum, asset) => sum + straightLineNetValue(asset),
    0,
  );

  const statusCounts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  const statusValues = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  for (const row of statusRows) {
    statusCounts[row.status] = Number(row.cnt);
    statusValues[row.status] = roundMoney(row.value);
  }

  return {
    total_count: Number(totalRow?.total_count ?? 0),
    total_value: roundMoney(totalRow?.total_value ?? 0),
    net_value: roundMoney(netValue),
    status_counts: statusCounts,
    status_values: statusValues,
  };
}

export async function getByDept(scope) {
  const filter = buildDeptFilter(scope, 'a.dept_id');
  const rows = await query(
    `SELECT a.dept_id, d.name AS dept_name, COUNT(*) AS count,
            COALESCE(SUM(a.price), 0) AS total_value
       FROM assets a
       JOIN departments d ON d.id = a.dept_id
      WHERE a.is_deleted = 0 AND ${filter.sql}
      GROUP BY a.dept_id, d.name
      ORDER BY total_value DESC, a.dept_id ASC`,
    filter.params,
  );
  return rows.map((row) => ({
    ...row,
    count: Number(row.count),
    total_value: roundMoney(row.total_value),
  }));
}

export async function getByCategory(scope) {
  const filter = buildDeptFilter(scope, 'a.dept_id');
  const rows = await query(
    `SELECT a.category_id, c.name AS category_name, COUNT(*) AS count,
            COALESCE(SUM(a.price), 0) AS total_value
       FROM assets a
       JOIN asset_categories c ON c.id = a.category_id
      WHERE a.is_deleted = 0 AND ${filter.sql}
      GROUP BY a.category_id, c.name
      ORDER BY total_value DESC`,
    filter.params,
  );
  return rows.map((row) => ({
    ...row,
    count: Number(row.count),
    total_value: roundMoney(row.total_value),
  }));
}

export async function getByStatus(scope) {
  const filter = buildDeptFilter(scope, 'dept_id');
  const rows = await query(
    `SELECT status, COUNT(*) AS count, COALESCE(SUM(price), 0) AS total_value
       FROM assets
      WHERE is_deleted = 0 AND ${filter.sql}
      GROUP BY status`,
    filter.params,
  );
  const map = new Map(rows.map((row) => [row.status, row]));
  return STATUSES.map((status) => ({
    status,
    count: Number(map.get(status)?.count ?? 0),
    total_value: roundMoney(map.get(status)?.total_value ?? 0),
  }));
}

export async function getDepreciation(scope) {
  const filter = buildDeptFilter(scope, 'a.dept_id');
  const rows = await query(
    `SELECT a.price, a.purchase_date, c.default_years, c.residual_rate
       FROM assets a
       JOIN asset_categories c ON c.id = a.category_id
      WHERE a.is_deleted = 0 AND ${filter.sql}`,
    filter.params,
  );

  const byYear = new Map();
  let originalValue = 0;
  let netValue = 0;

  for (const asset of rows) {
    const original = Number(asset.price) || 0;
    const net = straightLineNetValue(asset);
    originalValue += original;
    netValue += net;

    const year = asset.purchase_date ? String(asset.purchase_date).slice(0, 4) : '未填写';
    const bucket = byYear.get(year) ?? { year, count: 0, original_value: 0, net_value: 0 };
    bucket.count += 1;
    bucket.original_value += original;
    bucket.net_value += net;
    byYear.set(year, bucket);
  }

  const byYearList = [...byYear.values()]
    .map((bucket) => ({
      ...bucket,
      original_value: roundMoney(bucket.original_value),
      net_value: roundMoney(bucket.net_value),
    }))
    .sort((a, b) => String(a.year).localeCompare(String(b.year)));

  return {
    original_value: roundMoney(originalValue),
    net_value: roundMoney(netValue),
    depreciated_value: roundMoney(originalValue - netValue),
    by_year: byYearList,
  };
}

export async function getRecentChanges(scope) {
  const filter = buildDeptFilter(scope, 'a.dept_id');
  return query(
    `SELECT l.id, l.action, l.created_at, a.asset_no, a.name, a.dept_id,
            d.name AS dept_name, u.name AS user_name
       FROM asset_logs l
       JOIN assets a ON a.id = l.asset_id
       JOIN departments d ON d.id = a.dept_id
       LEFT JOIN users u ON u.id = l.user_id
      WHERE ${filter.sql}
      ORDER BY l.id DESC
      LIMIT 12`,
    filter.params,
  );
}

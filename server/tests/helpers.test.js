import test from 'node:test';
import assert from 'node:assert/strict';
import { formatAssetNo, isValidAssetNo } from '../src/lib/assetNo.js';
import { parseFlexibleDate } from '../src/lib/dates.js';
import { escapeFormula } from '../src/lib/excelSafe.js';
import { straightLineNetValue, roundMoney } from '../src/lib/finance.js';
import { summarizeStocktake } from '../src/lib/stocktake.js';
import { buildTree } from '../src/lib/tree.js';

test('资产编号格式化', () => {
  assert.equal(formatAssetNo('ZC', 2026, 1), 'ZC-2026-0001');
  assert.equal(formatAssetNo('ZC', 2026, 12345), 'ZC-2026-12345');
});

test('资产编号合法性', () => {
  assert.equal(isValidAssetNo('ZC-2026-0001'), true);
  assert.equal(isValidAssetNo('办公-PC_01'), true);
  assert.equal(isValidAssetNo(''), false);
  assert.equal(isValidAssetNo('a b'), false);
  assert.equal(isValidAssetNo('x'.repeat(51)), false);
});

test('日期解析：字符串与空值', () => {
  assert.deepEqual(parseFlexibleDate(''), { value: null });
  assert.deepEqual(parseFlexibleDate(null), { value: null });
  assert.deepEqual(parseFlexibleDate('2026-01-31'), { value: '2026-01-31' });
  assert.deepEqual(parseFlexibleDate('2026/1/5'), { value: '2026-01-05' });
  assert.deepEqual(parseFlexibleDate('2026年1月5日'), { value: '2026-01-05' });
});

test('日期解析：Excel 序列号与 Date', () => {
  assert.deepEqual(parseFlexibleDate(46023), { value: '2026-01-01' });
  assert.deepEqual(parseFlexibleDate(new Date(2026, 0, 31)), { value: '2026-01-31' });
});

test('日期解析：非法日期返回错误', () => {
  assert.ok(parseFlexibleDate('2026-02-30').error);
  assert.ok(parseFlexibleDate('not-a-date').error);
});

test('公式注入转义', () => {
  assert.equal(escapeFormula('=1+1'), "'=1+1");
  assert.equal(escapeFormula('+SUM(A1)'), "'+SUM(A1)");
  assert.equal(escapeFormula('@cmd'), "'@cmd");
  assert.equal(escapeFormula('普通文本'), '普通文本');
  assert.equal(escapeFormula(123), 123);
});

test('直线法折旧估算', () => {
  const asset = {
    price: 10000,
    purchase_date: '2024-01-01',
    default_years: 5,
    residual_rate: 0.05,
  };
  const net = straightLineNetValue(asset, new Date(2026, 0, 1));
  assert.equal(roundMoney(net), 6200);

  const future = straightLineNetValue(
    { ...asset, purchase_date: '2030-01-01' },
    new Date(2026, 0, 1),
  );
  assert.equal(future, 10000);

  const noDate = straightLineNetValue(
    { ...asset, purchase_date: null },
    new Date(2026, 0, 1),
  );
  assert.equal(noDate, 10000);
});

test('盘点汇总', () => {
  const summary = summarizeStocktake([
    { result: 'NORMAL', price: 100 },
    { result: 'MISSING', price: 200 },
    { result: 'DIFF', price: 300 },
    { result: 'EXTRA', price: 50 },
    { result: 'PENDING', price: 999 },
  ]);
  assert.equal(summary.total, 5);
  assert.equal(summary.checked, 4);
  assert.equal(summary.NORMAL, 1);
  assert.equal(summary.MISSING, 1);
  assert.equal(summary.missing_value, 200);
  assert.equal(summary.diff_value, 300);
});

test('部门树组装', () => {
  const tree = buildTree([
    { id: 1, parent_id: null, name: '总公司' },
    { id: 2, parent_id: 1, name: '财务部' },
    { id: 3, parent_id: 1, name: '信息中心' },
    { id: 4, parent_id: 3, name: '网络组' },
  ]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].children.length, 2);
  assert.equal(tree[0].children[1].children[0].name, '网络组');
});

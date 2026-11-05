import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDeptFilter, assertInScope } from '../src/lib/scope.js';
import { HttpError } from '../src/lib/httpError.js';

test('超级管理员不限制部门', () => {
  const filter = buildDeptFilter({ isSuper: true, deptIds: [] }, 'a.dept_id');
  assert.equal(filter.sql, '1 = 1');
  assert.deepEqual(filter.params, []);
});

test('普通用户按部门列表过滤', () => {
  const filter = buildDeptFilter({ isSuper: false, deptIds: [2, 3] }, 'a.dept_id');
  assert.equal(filter.sql, 'a.dept_id IN (?, ?)');
  assert.deepEqual(filter.params, [2, 3]);
});

test('没有部门范围时返回永假条件', () => {
  const filter = buildDeptFilter({ isSuper: false, deptIds: [] });
  assert.equal(filter.sql, '1 = 0');
  assert.deepEqual(filter.params, []);
});

test('非法列名回退到 dept_id，避免 SQL 注入', () => {
  const filter = buildDeptFilter(
    { isSuper: false, deptIds: [1] },
    'a.dept_id) OR 1=1 --',
  );
  assert.equal(filter.sql, 'dept_id IN (?)');
  assert.deepEqual(filter.params, [1]);
});

test('对象级校验拒绝范围外部门', () => {
  assert.throws(
    () => assertInScope({ isSuper: false, deptIds: [2, 3] }, 9),
    (error) => error instanceof HttpError && error.status === 404,
  );
  assert.doesNotThrow(() => assertInScope({ isSuper: false, deptIds: [2, 3] }, 3));
  assert.doesNotThrow(() => assertInScope({ isSuper: true, deptIds: [] }, 9));
});

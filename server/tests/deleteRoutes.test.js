import test from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/db.js';
import { categoriesRouter } from '../src/routes/categories.js';
import { departmentsRouter } from '../src/routes/departments.js';

/**
 * 直接取路由上最后一个处理函数，绕过鉴权中间件单独验证删除逻辑。
 */
function getDeleteHandler(router) {
  const layer = router.stack.find(
    (item) => item.route?.path === '/:id' && item.route.methods.delete,
  );
  assert.ok(layer, '未找到 DELETE /:id 路由');
  const stack = layer.route.stack;
  return stack[stack.length - 1].handle;
}

/**
 * 用内存桩替换连接池，不建立真实数据库连接。
 * tables 中登记每个 SELECT 的返回值，updates 记录写操作顺序。
 */
function stubDb({ selects = [], updates = [] } = {}) {
  const log = [];

  const respond = (sql, params) => {
    if (sql.startsWith('SELECT') || sql.startsWith('WITH')) {
      const match = selects.find((item) => sql.includes(item.match));
      if (!match) throw new Error(`未匹配的查询：${sql}`);
      return [match.rows(params), []];
    }
    log.push({ sql, params });
    const next = updates.shift();
    const affectedRows = next ?? 0;
    return [{ affectedRows }, []];
  };

  pool.query = async (sql, params = []) => respond(sql, params);
  pool.getConnection = async () => ({
    query: async (sql, params = []) => respond(sql, params),
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  });

  return log;
}

function makeRes() {
  const calls = [];
  return {
    calls,
    json(body) {
      calls.push(body);
      return body;
    },
  };
}

const reqFor = (id, query = {}) => ({
  validatedParams: { id },
  query,
  body: {},
});

test('分类无迁移目标且有资产时返回 409 和引用数量', async () => {
  stubDb({
    selects: [
      { match: 'FROM asset_categories WHERE id = ?', rows: () => [{ id: 1 }] },
      { match: 'COUNT(*) AS total FROM assets', rows: () => [{ total: 3 }] },
    ],
  });

  await assert.rejects(getDeleteHandler(categoriesRouter)(reqFor(1), makeRes()), (err) => {
    assert.equal(err.status, 409);
    assert.equal(err.details.reason, 'CATEGORY_IN_USE');
    assert.equal(err.details.assetCount, 3);
    return true;
  });
});

test('分类带迁移目标时先迁移资产再删除', async () => {
  const log = stubDb({
    selects: [
      { match: 'FROM asset_categories WHERE id = ?', rows: () => [{ id: 1 }] },
      { match: 'COUNT(*) AS total FROM assets', rows: () => [{ total: 3 }] },
    ],
    updates: [3, 1], // 迁移 3 项资产，删除 1 个分类
  });

  const res = makeRes();
  await getDeleteHandler(categoriesRouter)(reqFor(1, { target_id: '2' }), res);

  assert.deepEqual(res.calls[0], {
    code: 0,
    message: '分类已删除，3 项资产已迁移',
    data: { migratedAssets: 3 },
  });
  assert.match(log[0].sql, /^UPDATE assets SET category_id/);
  assert.deepEqual(log[0].params, [2, 1]);
  assert.match(log[1].sql, /^DELETE FROM asset_categories/);
});

test('分类迁移目标不能是自己', async () => {
  stubDb({
    selects: [
      { match: 'FROM asset_categories WHERE id = ?', rows: () => [{ id: 1 }] },
      { match: 'COUNT(*) AS total FROM assets', rows: () => [{ total: 0 }] },
    ],
  });

  await assert.rejects(
    getDeleteHandler(categoriesRouter)(reqFor(1, { target_id: '1' }), makeRes()),
    (err) => err.status === 400 && /不能是当前分类/.test(err.message),
  );
});

test('部门无迁移目标时返回全部关联数量', async () => {
  stubDb({
    selects: [
      { match: 'FROM departments WHERE id = ?', rows: () => [{ id: 1 }] },
      {
        match: 'COUNT(*) FROM stocktake_items WHERE expected_dept_id',
        rows: () => [{ children: 1, users: 2, assets: 3, stocktakes: 4, items: 5 }],
      },
    ],
  });

  await assert.rejects(getDeleteHandler(departmentsRouter)(reqFor(1), makeRes()), (err) => {
    assert.equal(err.status, 409);
    assert.equal(err.details.reason, 'DEPT_IN_USE');
    assert.deepEqual(
      { ...err.details, reason: undefined },
      { reason: undefined, children: 1, users: 2, assets: 3, stocktakes: 4, items: 5 },
    );
    return true;
  });
});

test('部门带迁移目标时迁移五类关联数据再删除', async () => {
  const log = stubDb({
    selects: [
      { match: 'WITH RECURSIVE dept_tree', rows: () => [{ id: 1 }, { id: 3 }] },
      {
        match: 'COUNT(*) FROM stocktake_items WHERE expected_dept_id',
        rows: () => [{ children: 0, users: 0, assets: 0, stocktakes: 0, items: 0 }],
      },
      { match: 'FROM departments WHERE id = ?', rows: () => [{ id: 1 }] },
    ],
    updates: [1, 2, 3, 4, 5, 1],
  });

  const res = makeRes();
  await getDeleteHandler(departmentsRouter)(reqFor(1, { target_id: '2' }), res);

  assert.equal(res.calls[0].message, '部门已删除，关联数据已迁移');
  assert.deepEqual(
    log.map((item) => item.sql.split(' ').slice(0, 3).join(' ')),
    [
      'UPDATE departments SET',
      'UPDATE users SET',
      'UPDATE assets SET',
      'UPDATE stocktakes SET',
      'UPDATE stocktake_items SET',
      'DELETE FROM departments',
    ],
  );
  assert.ok(
    log.slice(0, 5).every((item) => item.params[0] === 2 && item.params[1] === 1),
  );
  assert.deepEqual(log[5].params, [1]);
});

test('部门不能迁移到自己的下级部门', async () => {
  stubDb({
    selects: [
      { match: 'WITH RECURSIVE dept_tree', rows: () => [{ id: 1 }, { id: 2 }] },
      {
        match: 'COUNT(*) FROM stocktake_items WHERE expected_dept_id',
        rows: () => [{ children: 1, users: 0, assets: 0, stocktakes: 0, items: 0 }],
      },
      { match: 'FROM departments WHERE id = ?', rows: () => [{ id: 1 }] },
    ],
  });

  await assert.rejects(
    getDeleteHandler(departmentsRouter)(reqFor(1, { target_id: '2' }), makeRes()),
    (err) => err.status === 400 && /下级部门/.test(err.message),
  );
});

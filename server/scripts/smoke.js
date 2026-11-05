import { pool } from '../src/db.js';

const BASE = `${(process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '')}/api`;
const USERNAME = process.env.SMOKE_USERNAME || process.env.ADMIN_USERNAME;
const PASSWORD = process.env.SMOKE_PASSWORD || process.env.ADMIN_PASSWORD;
const FULL = process.argv.includes('--full');

if (!USERNAME || !PASSWORD) {
  console.error('请设置 SMOKE_USERNAME / SMOKE_PASSWORD（或 ADMIN_USERNAME / ADMIN_PASSWORD）');
  process.exit(1);
}

let failures = 0;
let counter = 0;

function newSession() {
  return { cookie: '' };
}

async function request(session, method, path, { body, form, raw = false } = {}) {
  const headers = {};
  if (session?.cookie) headers.Cookie = session.cookie;
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const response = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  const setCookies = response.headers.getSetCookie?.() ?? [];
  for (const cookie of setCookies) {
    if (cookie.startsWith('ap_session=')) session.cookie = cookie.split(';')[0];
  }

  if (raw) return response;
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // 非 JSON 响应
  }
  return { status: response.status, json, text };
}

async function step(name, fn) {
  try {
    await fn();
    console.log(`✓ ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`✗ ${name}: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  const health = await request(null, 'GET', '/health');
  assert(health.status === 200 && health.json?.code === 0, '健康检查失败');

  const admin = newSession();
  await step('管理员登录', async () => {
    const result = await request(admin, 'POST', '/auth/login', {
      body: { username: USERNAME, password: PASSWORD },
    });
    assert(result.status === 200 && result.json?.code === 0, result.json?.message || '登录失败');
    assert(admin.cookie, '登录后没有拿到会话 Cookie');
  });

  await step('获取当前用户', async () => {
    const result = await request(admin, 'GET', '/auth/me');
    assert(result.status === 200, `状态码 ${result.status}`);
    assert(result.json.data.role === 'SUPER_ADMIN', '当前账号不是超级管理员');
    assert(
      result.json.data.must_change_password === false,
      '管理员仍需修改初始密码：请先登录网页修改密码，再运行冒烟测试',
    );
  });

  let departments;
  await step('部门列表', async () => {
    const result = await request(admin, 'GET', '/departments');
    assert(result.status === 200 && Array.isArray(result.json.data), '部门列表异常');
    assert(result.json.data.length > 0, '部门为空，请先导入 seed.sql');
    departments = result.json.data;
  });

  let categories;
  await step('分类列表', async () => {
    const result = await request(admin, 'GET', '/categories');
    assert(result.status === 200 && Array.isArray(result.json.data), '分类列表异常');
    assert(result.json.data.length > 0, '分类为空，请先导入 seed.sql');
    categories = result.json.data;
  });

  await step('资产列表', async () => {
    const result = await request(admin, 'GET', '/assets?page=1&pageSize=5');
    assert(result.status === 200 && Array.isArray(result.json.data.items), '资产列表异常');
  });

  await step('统计概览', async () => {
    const result = await request(admin, 'GET', '/stats/overview');
    assert(result.status === 200, `状态码 ${result.status}`);
    assert(typeof result.json.data.total_count === 'number', '统计字段异常');
  });

  await step('下载导入模板', async () => {
    const response = await request(admin, 'GET', '/assets/template', { raw: true });
    assert(response.status === 200, `状态码 ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    assert(buffer.length > 1000, '模板文件为空');
    assert(
      response.headers.get('content-type')?.includes('spreadsheetml'),
      '模板 Content-Type 不正确',
    );
  });

  await step('导出资产台账', async () => {
    const response = await request(admin, 'GET', '/assets/export', { raw: true });
    assert(response.status === 200, `状态码 ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    assert(buffer.length > 1000, '导出文件为空');
  });

  if (FULL) {
    await fullFlow(admin, departments, categories);
  } else {
    console.log('\n提示：加 --full 可执行跨部门越权与盘点的完整测试（会创建并清理临时数据）');
  }
}

async function fullFlow(admin, departments, categories) {
  counter += 1;
  const suffix = `${Date.now()}${counter}`;
  const deptCode = `SMOKE_${suffix}`;
  const created = { depts: [], users: [], assets: [], tasks: [] };

  try {
    let deptId;
    await step('创建临时部门', async () => {
      const result = await request(admin, 'POST', '/departments', {
        body: { name: `冒烟测试部${suffix}`, code: deptCode, parent_id: null, sort: 9999 },
      });
      assert(result.status === 200 && result.json.code === 0, result.json?.message || '创建失败');
      deptId = result.json.data.id;
      created.depts.push(deptId);
    });

    let otherDeptId;
    await step('创建另一个临时部门', async () => {
      const result = await request(admin, 'POST', '/departments', {
        body: { name: `冒烟外部部门${suffix}`, code: `${deptCode}_OTHER`, parent_id: null, sort: 9999 },
      });
      assert(result.status === 200, result.json?.message || '创建失败');
      otherDeptId = result.json.data.id;
      created.depts.push(otherDeptId);
    });

    const username = `smoke_${suffix}`;
    let tempPassword;
    let smokeUserId;
    await step('创建临时普通用户', async () => {
      const result = await request(admin, 'POST', '/users', {
        body: { username, name: '冒烟用户', dept_id: deptId, role: 'USER' },
      });
      assert(result.status === 200, result.json?.message || '创建失败');
      tempPassword = result.json.data.tempPassword;
      smokeUserId = result.json.data.id;
      created.users.push(smokeUserId);
      assert(tempPassword, '没有返回临时密码');
    });

    let assetId;
    await step('创建临时资产', async () => {
      const result = await request(admin, 'POST', '/assets', {
        body: {
          name: `冒烟资产${suffix}`,
          category_id: categories[0].id,
          dept_id: deptId,
          status: 'IN_STOCK',
          price: 123.45,
        },
      });
      assert(result.status === 200, result.json?.message || '创建失败');
      assetId = result.json.data.id;
      created.assets.push(assetId);
      assert(result.json.data.asset_no, '没有生成资产编号');
    });

    let otherAssetId;
    await step('创建其他部门资产', async () => {
      const result = await request(admin, 'POST', '/assets', {
        body: {
          name: `冒烟外部资产${suffix}`,
          category_id: categories[0].id,
          dept_id: otherDeptId,
          price: 66,
        },
      });
      assert(result.status === 200, result.json?.message || '创建失败');
      otherAssetId = result.json.data.id;
      created.assets.push(otherAssetId);
    });

    const smoke = newSession();
    await step('普通用户首次登录并改密', async () => {
      const login = await request(smoke, 'POST', '/auth/login', {
        body: { username, password: tempPassword },
      });
      assert(login.status === 200, login.json?.message || '登录失败');
      assert(login.json.data.must_change_password === true, '首次登录应要求改密');

      const blocked = await request(smoke, 'GET', '/assets');
      assert(blocked.status === 403, '未改密时不应允许访问业务接口');

      const changed = await request(smoke, 'POST', '/auth/password', {
        body: { currentPassword: tempPassword, newPassword: 'Smoke12345' },
      });
      assert(changed.status === 200, changed.json?.message || '改密失败');

      const retry = await request(smoke, 'GET', '/assets');
      assert(retry.status === 200, retry.json?.message || '改密后仍无法访问');
    });

    await step('普通用户只能看到本部门资产', async () => {
      const list = await request(smoke, 'GET', '/assets?page=1&pageSize=100');
      assert(list.status === 200, `状态码 ${list.status}`);
      const ids = list.json.data.items.map((item) => item.id);
      assert(ids.includes(assetId), '看不到本部门资产');
      assert(!ids.includes(otherAssetId), '看到了其他部门资产');

      const own = await request(smoke, 'GET', `/assets/${assetId}`);
      assert(own.status === 200, '无法查看本部门资产详情');

      const cross = await request(smoke, 'GET', `/assets/${otherAssetId}`);
      assert(cross.status === 404, `跨部门读取应返回 404，实际 ${cross.status}`);
    });

    await step('普通用户不能新增或删除资产', async () => {
      const create = await request(smoke, 'POST', '/assets', {
        body: { name: '越权资产', category_id: categories[0].id, dept_id: deptId },
      });
      assert(create.status === 403, `越权新增应返回 403，实际 ${create.status}`);

      const remove = await request(smoke, 'DELETE', `/assets/${assetId}`);
      assert(remove.status === 403, `越权删除应返回 403，实际 ${remove.status}`);
    });

    let taskId;
    await step('创建盘点并核对完成', async () => {
      const create = await request(admin, 'POST', '/stocktakes', {
        body: { name: `冒烟盘点${suffix}`, dept_id: deptId },
      });
      assert(create.status === 200, create.json?.message || '创建盘点失败');
      taskId = create.json.data.task.id;
      created.tasks.push(taskId);
      assert(create.json.data.task.counts.PENDING === 1, '盘点快照数量不正确');

      const itemId = create.json.data.items[0].id;
      const check = await request(admin, 'PUT', `/stocktakes/${taskId}/items/${itemId}`, {
        body: { result: 'NORMAL', remark: '冒烟测试' },
      });
      assert(check.status === 200, check.json?.message || '核对失败');

      const finish = await request(admin, 'POST', `/stocktakes/${taskId}/finish`, {
        body: { force: false },
      });
      assert(finish.status === 200, finish.json?.message || '完成盘点失败');
      assert(finish.json.data.task.counts.NORMAL === 1, '盘点结果不正确');
    });

    await step('盘点进行中禁止删除资产', async () => {
      const create = await request(admin, 'POST', '/stocktakes', {
        body: { name: `冒烟盘点2${suffix}`, dept_id: deptId },
      });
      assert(create.status === 200, create.json?.message || '创建盘点失败');
      const secondTaskId = create.json.data.task.id;
      created.tasks.push(secondTaskId);

      const remove = await request(admin, 'DELETE', `/assets/${assetId}`);
      assert(remove.status === 409, `盘点中删除资产应返回 409，实际 ${remove.status}`);

      const finish = await request(admin, 'POST', `/stocktakes/${secondTaskId}/finish`, {
        body: { force: true },
      });
      assert(finish.status === 200, finish.json?.message || '强制完成失败');
    });
  } finally {
    await cleanup(created);
  }
}

async function cleanup(created) {
  try {
    if (created.tasks.length) {
      const placeholders = created.tasks.map(() => '?').join(', ');
      await pool.query(`DELETE FROM stocktake_items WHERE task_id IN (${placeholders})`, created.tasks);
      await pool.query(`DELETE FROM stocktakes WHERE id IN (${placeholders})`, created.tasks);
    }
    if (created.assets.length) {
      const placeholders = created.assets.map(() => '?').join(', ');
      await pool.query(`DELETE FROM asset_logs WHERE asset_id IN (${placeholders})`, created.assets);
      await pool.query(`DELETE FROM assets WHERE id IN (${placeholders})`, created.assets);
    }
    if (created.users.length) {
      const placeholders = created.users.map(() => '?').join(', ');
      await pool.query(`DELETE FROM users WHERE id IN (${placeholders})`, created.users);
    }
    if (created.depts.length) {
      const placeholders = created.depts.map(() => '?').join(', ');
      await pool.query(`DELETE FROM departments WHERE id IN (${placeholders})`, created.depts);
    }
    console.log('临时测试数据已清理');
  } catch (error) {
    console.error('清理临时数据失败：', error.message);
    failures += 1;
  }
}

main()
  .catch((error) => {
    console.error(error);
    failures += 1;
  })
  .finally(async () => {
    await pool.end();
    if (failures > 0) {
      console.error(`\n冒烟测试失败：${failures} 项`);
      process.exit(1);
    }
    console.log('\n冒烟测试全部通过');
  });

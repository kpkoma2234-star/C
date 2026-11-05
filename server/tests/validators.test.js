import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assetSchema,
  loginSchema,
  changePasswordSchema,
  stocktakeFinishSchema,
} from '../src/validators/index.js';

test('资产入参默认值与空值处理', () => {
  const asset = assetSchema.parse({
    asset_no: '',
    name: '测试电脑',
    category_id: 1,
    dept_id: 2,
    spec: '',
    status: undefined,
  });
  assert.equal(asset.asset_no, null);
  assert.equal(asset.spec, null);
  assert.equal(asset.status, 'IN_STOCK');
  assert.equal(asset.price, 0);
  assert.equal(asset.purchase_date, null);
});

test('资产状态非法时拒绝', () => {
  assert.throws(() =>
    assetSchema.parse({
      name: '测试',
      category_id: 1,
      dept_id: 2,
      status: 'UNKNOWN',
    }),
  );
});

test('资产编号非法字符时拒绝', () => {
  assert.throws(() =>
    assetSchema.parse({
      asset_no: 'ZC#001',
      name: '测试',
      category_id: 1,
      dept_id: 2,
    }),
  );
});

test('登录参数校验', () => {
  assert.throws(() => loginSchema.parse({ username: '', password: '' }));
  const ok = loginSchema.parse({ username: ' admin ', password: 'x' });
  assert.equal(ok.username, 'admin');
});

test('新密码强度校验', () => {
  assert.throws(() =>
    changePasswordSchema.parse({ currentPassword: 'old', newPassword: '12345678' }),
  );
  assert.throws(() =>
    changePasswordSchema.parse({ currentPassword: 'old', newPassword: 'abcdefgh' }),
  );
  assert.doesNotThrow(() =>
    changePasswordSchema.parse({ currentPassword: 'old', newPassword: 'abc12345' }),
  );
});

test('强制完成参数默认 false', () => {
  assert.equal(stocktakeFinishSchema.parse({}).force, false);
  assert.equal(stocktakeFinishSchema.parse({ force: 'true' }).force, true);
  assert.equal(stocktakeFinishSchema.parse({ force: 1 }).force, true);
  assert.equal(stocktakeFinishSchema.parse({ force: 'false' }).force, false);
});

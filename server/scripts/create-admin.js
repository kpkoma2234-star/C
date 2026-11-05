import { parseArgs } from 'node:util';
import { pool, queryOne } from '../src/db.js';
import { hashPassword, generatePassword } from '../src/lib/password.js';

const { values } = parseArgs({
  options: {
    username: { type: 'string' },
    name: { type: 'string' },
    password: { type: 'string' },
    reset: { type: 'boolean', default: false },
  },
});

const username = values.username || process.env.ADMIN_USERNAME || 'admin';
const displayName = values.name || process.env.ADMIN_NAME || '系统管理员';
const password = values.password || process.env.ADMIN_PASSWORD || generatePassword();

async function main() {
  const existing = await queryOne('SELECT id, username FROM users WHERE username = ?', [username]);
  if (existing && !values.reset) {
    console.error(`用户 ${username} 已存在。如需重置密码，请加 --reset 参数。`);
    process.exitCode = 1;
    return;
  }

  const passwordHash = await hashPassword(password);

  if (existing) {
    await pool.query(
      `UPDATE users
          SET password_hash = ?, name = ?, role = 'SUPER_ADMIN',
              status = 1, must_change_password = 1
        WHERE id = ?`,
      [passwordHash, displayName, existing.id],
    );
    console.log('已重置超级管理员账号：');
  } else {
    await pool.query(
      `INSERT INTO users
        (username, password_hash, name, dept_id, role, status, must_change_password)
       VALUES (?, ?, ?, NULL, 'SUPER_ADMIN', 1, 1)`,
      [username, passwordHash, displayName],
    );
    console.log('已创建超级管理员账号：');
  }

  console.log(`  用户名：${username}`);
  console.log(`  初始密码：${password}`);
  console.log('首次登录后系统会强制修改密码，请妥善保管以上信息。');
}

main()
  .catch((error) => {
    console.error('创建管理员失败：', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

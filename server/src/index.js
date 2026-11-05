import { app } from './app.js';
import { config } from './config.js';
import { pingDb, pool } from './db.js';

async function main() {
  try {
    await pingDb();
  } catch (error) {
    console.error('数据库连接失败：', error.message);
    process.exit(1);
  }

  const server = app.listen(config.port, '127.0.0.1', () => {
    console.log(`固定资产管理平台 API 已启动：http://127.0.0.1:${config.port}/api`);
    console.log(`运行环境：${config.nodeEnv}`);
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`收到 ${signal}，正在关闭服务...`);
    server.close(async () => {
      try {
        await pool.end();
      } finally {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main();

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 本地开发时加载 server/.env；生产环境只认 systemd 的 EnvironmentFile，
// 避免上传的 .env 覆盖服务器配置。
if (process.env.NODE_ENV !== 'production') {
  try {
    process.loadEnvFile(path.resolve(__dirname, '..', '.env'));
  } catch {
    // 没有 .env 时使用默认值
  }
}

const env = process.env;

function num(name, fallback) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`环境变量 ${name} 不是有效数字：${raw}`);
  return value;
}

function bool(name, fallback = false) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  return raw === 'true' || raw === '1';
}

const isProd = env.NODE_ENV === 'production';
const jwtSecret = env.JWT_SECRET || '';
if (isProd && (!jwtSecret || jwtSecret.includes('please-change'))) {
  throw new Error('生产环境必须设置随机 JWT_SECRET（openssl rand -hex 32）');
}

const allowedOrigins = (env.APP_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((item) => item.trim().replace(/\/+$/, ''))
  .filter(Boolean);

export const config = {
  nodeEnv: env.NODE_ENV || 'development',
  isProd,
  port: num('PORT', 3000),
  timezone: env.TZ || 'Asia/Shanghai',
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: num('DB_PORT', 3306),
    database: env.DB_NAME || 'asset_platform',
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
    poolSize: num('DB_POOL_SIZE', 10),
  },
  jwtSecret: jwtSecret || 'dev-only-insecure-secret-change-me-please',
  jwtTtlHours: num('JWT_TTL_HOURS', 8),
  cookieName: 'ap_session',
  cookieSecure: bool('COOKIE_SECURE', false),
  allowedOrigins,
  publicBaseUrl: (env.PUBLIC_BASE_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  assetNoPrefix: env.ASSET_NO_PREFIX || 'ZC',
  importMaxRows: num('IMPORT_MAX_ROWS', 5000),
  labelMax: num('LABEL_MAX', 300),
  bcryptRounds: num('BCRYPT_ROUNDS', 12),
};

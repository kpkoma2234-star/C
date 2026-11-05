import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { HttpError } from './lib/httpError.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { notFoundHandler, errorHandler } from './middleware/error.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { departmentsRouter } from './routes/departments.js';
import { categoriesRouter } from './routes/categories.js';
import { assetsRouter } from './routes/assets.js';
import { stocktakesRouter } from './routes/stocktakes.js';
import { statsRouter } from './routes/stats.js';

export const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet());
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

app.use((req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.headers.origin;
  if (origin && !config.allowedOrigins.includes(origin)) {
    throw new HttpError(403, '请求来源不被允许');
  }

  // DELETE / restore 等请求可能没有 body，不能因为没有 Content-Type 就拦掉；
  // 只有实际带 body 的写请求才要求 JSON 或 multipart。
  const hasBody =
    Number(req.headers['content-length'] || 0) > 0 ||
    Boolean(req.headers['transfer-encoding']);
  const contentType = String(req.headers['content-type'] || '');
  if (
    hasBody &&
    !contentType.includes('application/json') &&
    !contentType.includes('multipart/form-data')
  ) {
    throw new HttpError(415, '仅支持 JSON 或文件上传请求');
  }
  next();
});

app.use('/api', healthRouter);
app.use('/api', apiLimiter);

app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/departments', departmentsRouter);
app.use('/api/categories', categoriesRouter);
app.use('/api/assets', assetsRouter);
app.use('/api/stocktakes', stocktakesRouter);
app.use('/api/stats', statsRouter);

app.use('/api', notFoundHandler);
app.use(errorHandler);

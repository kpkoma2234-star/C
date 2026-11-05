import { Router } from 'express';
import { config } from '../config.js';
import { pingDb } from '../db.js';

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res) => {
  try {
    await pingDb();
    res.json({
      code: 0,
      message: 'ok',
      data: { status: 'ok', uptime: Math.round(process.uptime()) },
    });
  } catch {
    res.status(503).json({ code: 503, message: '数据库不可用', data: null });
  }
});

healthRouter.get('/meta', (_req, res) => {
  res.json({
    code: 0,
    message: 'ok',
    data: { publicBaseUrl: config.publicBaseUrl },
  });
});

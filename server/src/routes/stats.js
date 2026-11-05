import { Router } from 'express';
import { requireAuth, requirePasswordChanged } from '../middleware/auth.js';
import {
  getOverview,
  getByDept,
  getByCategory,
  getByStatus,
  getDepreciation,
  getRecentChanges,
} from '../services/statsService.js';
import { ok } from '../lib/respond.js';

export const statsRouter = Router();
statsRouter.use(requireAuth, requirePasswordChanged);

statsRouter.get('/overview', async (req, res) => {
  return ok(res, await getOverview(req.scope));
});

statsRouter.get('/by-dept', async (req, res) => {
  return ok(res, await getByDept(req.scope));
});

statsRouter.get('/by-category', async (req, res) => {
  return ok(res, await getByCategory(req.scope));
});

statsRouter.get('/by-status', async (req, res) => {
  return ok(res, await getByStatus(req.scope));
});

statsRouter.get('/depreciation', async (req, res) => {
  return ok(res, await getDepreciation(req.scope));
});

statsRouter.get('/recent', async (req, res) => {
  return ok(res, await getRecentChanges(req.scope));
});

import { Router } from 'express';
import { adaptiveEvaluateSchema, adaptiveRiskSettingsSchema } from '@ptrm/shared';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { adaptiveService } from './adaptive.service';

export const adaptiveRouter = Router();

adaptiveRouter.use(requireAuth);

adaptiveRouter.get('/settings', async (req, res, next) => {
  try {
    const data = await adaptiveService.getSettings(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

adaptiveRouter.put(
  '/settings',
  validateBody(adaptiveRiskSettingsSchema),
  async (req, res, next) => {
    try {
      const data = await adaptiveService.updateSettings(req.user!.id, req.body, req.ip);
      res.json({ success: true, data, timestamp: new Date().toISOString() });
    } catch (err) {
      next(err);
    }
  }
);

adaptiveRouter.get('/performance', async (req, res, next) => {
  try {
    const data = await adaptiveService.getPerformanceReport(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

adaptiveRouter.get('/outcomes', async (req, res, next) => {
  try {
    const data = await adaptiveService.getOutcomesDashboard(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

adaptiveRouter.post(
  '/evaluate',
  validateBody(adaptiveEvaluateSchema),
  async (req, res, next) => {
    try {
      const data = await adaptiveService.evaluateTrade(req.user!.id, req.body, req.ip);
      res.json({ success: true, data, timestamp: new Date().toISOString() });
    } catch (err) {
      next(err);
    }
  }
);

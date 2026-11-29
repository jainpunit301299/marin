import { Router } from 'express';
import { tradingRiskProfileSchema } from '@ptrm/shared';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { settingsService } from './settings.service';

export const settingsRouter = Router();

settingsRouter.use(requireAuth);

settingsRouter.get('/risk-profiles', async (req, res, next) => {
  try {
    const profiles = await settingsService.listRiskProfiles(req.user!.id);
    res.json({
      success: true,
      data: profiles,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

settingsRouter.post(
  '/risk-profiles',
  validateBody(tradingRiskProfileSchema),
  async (req, res, next) => {
    try {
      const profile = await settingsService.createRiskProfile(req.user!.id, req.body, req.ip);
      res.status(201).json({
        success: true,
        data: profile,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

settingsRouter.put(
  '/risk-profiles/:id',
  validateBody(tradingRiskProfileSchema),
  async (req, res, next) => {
    try {
      const profile = await settingsService.updateRiskProfile(
        String(req.params.id),
        req.user!.id,
        req.body,
        req.ip
      );
      res.json({
        success: true,
        data: profile,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

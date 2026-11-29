import { Router } from 'express';
import { z } from 'zod';
import { paperOrderSchema, spreadLegSchema } from '@ptrm/shared';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { paperService } from '../paper-trading/paper.service';
import { validateAndCalculateSpread } from '../risk/spread.calculator';
import { plansRepo } from '../plans/plans.repo';

const validateSpreadRequestSchema = z.object({
  strategyType: z.enum([
    'BULL_CALL_SPREAD',
    'BEAR_CALL_SPREAD',
    'BULL_PUT_SPREAD',
    'BEAR_PUT_SPREAD',
  ]),
  legs: z.array(spreadLegSchema).min(1).max(2),
});

export const riskRouter = Router();

riskRouter.use(requireAuth);

riskRouter.get('/status', async (req, res, next) => {
  try {
    const data = await paperService.getRiskStatus(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

riskRouter.post('/evaluate', validateBody(paperOrderSchema), async (req, res, next) => {
  try {
    const data = await paperService.evaluatePreTrade(req.user!.id, req.body);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

riskRouter.post(
  '/validate-spread',
  validateBody(validateSpreadRequestSchema),
  async (req, res, next) => {
    try {
      const activePlan = await plansRepo.findActiveByUser(req.user!.id);
      const costs = activePlan?.config?.capitalRisk.costs ?? {
        brokeragePerOrder: 0,
        taxesAndChargesPct: 0,
        slippagePct: 0,
        includeCostsInRisk: false,
      };
      const data = validateAndCalculateSpread(req.body.strategyType, req.body.legs, costs);
      res.json({ success: true, data, timestamp: new Date().toISOString() });
    } catch (err) {
      next(err);
    }
  }
);

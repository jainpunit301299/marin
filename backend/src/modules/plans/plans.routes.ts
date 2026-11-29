import { Router } from 'express';
import { tradingPlanConfigSchema, tradingPlanSchema } from '../../shared';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { plansService } from './plans.service';

export const plansRouter = Router();

plansRouter.use(requireAuth);

plansRouter.get('/', async (req, res, next) => {
  try {
    const data = await plansService.listPlans(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

plansRouter.get('/active', async (req, res, next) => {
  try {
    const data = await plansService.getActivePlan(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

plansRouter.post('/preview', validateBody(tradingPlanConfigSchema), (req, res) => {
  const data = plansService.previewPlanBudget(req.body);
  res.json({ success: true, data, timestamp: new Date().toISOString() });
});

plansRouter.post('/', validateBody(tradingPlanSchema), async (req, res, next) => {
  try {
    const data = await plansService.createPlan(req.user!.id, req.body, req.ip);
    res.status(201).json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

plansRouter.put('/:id', validateBody(tradingPlanSchema), async (req, res, next) => {
  try {
    const data = await plansService.updatePlan(String(req.params.id), req.user!.id, req.body, req.ip);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

plansRouter.post('/:id/activate', async (req, res, next) => {
  try {
    const data = await plansService.activatePlan(String(req.params.id), req.user!.id, req.ip);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

plansRouter.delete('/:id', async (req, res, next) => {
  try {
    await plansService.deletePlan(String(req.params.id), req.user!.id, req.ip);
    res.json({ success: true, data: { deleted: true }, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

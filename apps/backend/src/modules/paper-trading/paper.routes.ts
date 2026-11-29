import { Router } from 'express';
import { closePositionSchema, markPositionSchema, paperOrderSchema } from '@ptrm/shared';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { paperService } from './paper.service';

export const paperRouter = Router();

paperRouter.use(requireAuth);

paperRouter.get('/dashboard', async (req, res, next) => {
  try {
    const data = await paperService.getDashboardSummary(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

paperRouter.get('/orders', async (req, res, next) => {
  try {
    const data = await paperService.listOrders(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

paperRouter.post('/orders', validateBody(paperOrderSchema), async (req, res, next) => {
  try {
    const data = await paperService.placePaperOrder(req.user!.id, req.body, req.ip);
    res.status(201).json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

paperRouter.get('/positions', async (req, res, next) => {
  try {
    const data = await paperService.listPositions(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

paperRouter.patch(
  '/positions/:id/mark',
  validateBody(markPositionSchema),
  async (req, res, next) => {
    try {
      const data = await paperService.markPosition(req.user!.id, String(req.params.id), req.body);
      res.json({ success: true, data, timestamp: new Date().toISOString() });
    } catch (err) {
      next(err);
    }
  }
);

paperRouter.post(
  '/positions/:id/close',
  validateBody(closePositionSchema),
  async (req, res, next) => {
    try {
      const data = await paperService.closePosition(
        req.user!.id,
        String(req.params.id),
        req.body.exitPrice,
        req.ip
      );
      res.json({ success: true, data, timestamp: new Date().toISOString() });
    } catch (err) {
      next(err);
    }
  }
);

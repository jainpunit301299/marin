import { Router } from 'express';
import { brokerConnectionSchema } from '@ptrm/shared';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { brokerService } from './broker.service';

export const brokerRouter = Router();

brokerRouter.use(requireAuth);

brokerRouter.get('/catalog', (_req, res) => {
  res.json({
    success: true,
    data: brokerService.getCatalog(),
    timestamp: new Date().toISOString(),
  });
});

brokerRouter.get('/connections', async (req, res, next) => {
  try {
    const data = await brokerService.listConnections(req.user!.id);
    res.json({
      success: true,
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

brokerRouter.post(
  '/connections',
  validateBody(brokerConnectionSchema),
  async (req, res, next) => {
    try {
      const created = await brokerService.createConnection(req.user!.id, req.body, req.ip);
      res.status(201).json({
        success: true,
        data: created,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

brokerRouter.put(
  '/connections/:id',
  validateBody(brokerConnectionSchema),
  async (req, res, next) => {
    try {
      const updated = await brokerService.updateConnection(
        String(req.params.id),
        req.user!.id,
        req.body,
        req.ip
      );
      res.json({
        success: true,
        data: updated,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  }
);

brokerRouter.delete('/connections/:id', async (req, res, next) => {
  try {
    await brokerService.deleteConnection(String(req.params.id), req.user!.id, req.ip);
    res.json({
      success: true,
      data: { deleted: true },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

brokerRouter.post('/connections/:id/connect', async (req, res, next) => {
  try {
    await brokerService.attemptConnect(String(req.params.id), req.user!.id, req.ip);
  } catch (err) {
    next(err);
  }
});

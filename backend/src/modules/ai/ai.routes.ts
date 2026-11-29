import { Router } from 'express';
import {
  aiAnalysisRequestSchema,
  aiCoachRequestSchema,
  aiProviderConfigSchema,
} from '../../shared';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { aiService } from './ai.service';
import { coachService } from './coach.service';

export const aiRouter = Router();

aiRouter.use(requireAuth);

aiRouter.get('/catalog', (_req, res) => {
  res.json({
    success: true,
    data: aiService.getCatalog(),
    timestamp: new Date().toISOString(),
  });
});

aiRouter.get('/configs', async (req, res, next) => {
  try {
    const configs = await aiService.listConfigs(req.user!.id);
    res.json({
      success: true,
      data: configs,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/configs', validateBody(aiProviderConfigSchema), async (req, res, next) => {
  try {
    const created = await aiService.createConfig(req.user!.id, req.body, req.ip);
    res.status(201).json({
      success: true,
      data: created,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

aiRouter.put('/configs/:id', validateBody(aiProviderConfigSchema), async (req, res, next) => {
  try {
    const updated = await aiService.updateConfig(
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
});

aiRouter.delete('/configs/:id', async (req, res, next) => {
  try {
    await aiService.deleteConfig(String(req.params.id), req.user!.id, req.ip);
    res.json({
      success: true,
      data: { deleted: true },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/analyze', validateBody(aiAnalysisRequestSchema), async (req, res, next) => {
  try {
    const result = await aiService.analyze(req.user!.id, req.body, req.ip);
    res.json({
      success: true,
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/coach', validateBody(aiCoachRequestSchema), async (req, res, next) => {
  try {
    const result = await coachService.runCoachAnalysis(req.user!.id, req.body, req.ip);
    res.json({
      success: true,
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

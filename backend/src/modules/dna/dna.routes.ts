import { Router } from 'express';
import {
  dnaLearningItemSchema,
  feedbackResponseSchema,
  patternUpdateSchema,
  tradeScreenshotSchema,
  tradingRuleSchema,
  tradingSetupSchema,
} from '../../shared';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { dnaService } from './dna.service';

export const dnaRouter = Router();

dnaRouter.use(requireAuth);

dnaRouter.get('/overview', async (req, res, next) => {
  try {
    const data = await dnaService.getOverview(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

// Rules (with versioning & explicit user approval)
dnaRouter.post('/rules', validateBody(tradingRuleSchema), async (req, res, next) => {
  try {
    const data = await dnaService.createRule(req.user!.id, req.body, req.ip);
    res.status(201).json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

dnaRouter.put('/rules/:id', validateBody(tradingRuleSchema), async (req, res, next) => {
  try {
    const data = await dnaService.createRuleRevision(
      String(req.params.id),
      req.user!.id,
      req.body,
      req.ip
    );
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

dnaRouter.post('/rules/:id/approve', async (req, res, next) => {
  try {
    const data = await dnaService.approveRule(String(req.params.id), req.user!.id, req.ip);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

dnaRouter.post('/rules/:id/deactivate', async (req, res, next) => {
  try {
    const data = await dnaService.deactivateRule(String(req.params.id), req.user!.id, req.ip);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

// Setups
dnaRouter.post('/setups', validateBody(tradingSetupSchema), async (req, res, next) => {
  try {
    const data = await dnaService.createSetup(req.user!.id, req.body);
    res.status(201).json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

dnaRouter.put('/setups/:id', validateBody(tradingSetupSchema), async (req, res, next) => {
  try {
    const data = await dnaService.updateSetup(String(req.params.id), req.user!.id, req.body);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

dnaRouter.delete('/setups/:id', async (req, res, next) => {
  try {
    await dnaService.deleteSetup(String(req.params.id), req.user!.id);
    res.json({ success: true, data: { deleted: true }, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

// Learning Items
dnaRouter.post('/learning', validateBody(dnaLearningItemSchema), async (req, res, next) => {
  try {
    const data = await dnaService.createLearningItem(req.user!.id, req.body);
    res.status(201).json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

dnaRouter.put('/learning/:id', validateBody(dnaLearningItemSchema), async (req, res, next) => {
  try {
    const data = await dnaService.updateLearningItem(
      String(req.params.id),
      req.user!.id,
      req.body
    );
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

dnaRouter.delete('/learning/:id', async (req, res, next) => {
  try {
    await dnaService.deleteLearningItem(String(req.params.id), req.user!.id);
    res.json({ success: true, data: { deleted: true }, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

// Screenshots
dnaRouter.get('/screenshots', async (req, res, next) => {
  try {
    const journalEntryId =
      typeof req.query.journalEntryId === 'string' ? req.query.journalEntryId : undefined;
    const paperPositionId =
      typeof req.query.paperPositionId === 'string' ? req.query.paperPositionId : undefined;
    const data = await dnaService.listScreenshots(
      req.user!.id,
      journalEntryId,
      paperPositionId
    );
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

dnaRouter.post('/screenshots', validateBody(tradeScreenshotSchema), async (req, res, next) => {
  try {
    const data = await dnaService.addScreenshot(req.user!.id, req.body);
    res.status(201).json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

dnaRouter.delete('/screenshots/:id', async (req, res, next) => {
  try {
    await dnaService.deleteScreenshot(String(req.params.id), req.user!.id);
    res.json({ success: true, data: { deleted: true }, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

// Feedback & Patterns
dnaRouter.get('/feedback', async (req, res, next) => {
  try {
    const data = await dnaService.listFeedbackHistory(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

dnaRouter.put('/feedback/:id', validateBody(feedbackResponseSchema), async (req, res, next) => {
  try {
    const data = await dnaService.respondToFeedback(
      String(req.params.id),
      req.user!.id,
      req.body
    );
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

dnaRouter.get('/patterns', async (req, res, next) => {
  try {
    const data = await dnaService.listPatterns(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

dnaRouter.put('/patterns/:id', validateBody(patternUpdateSchema), async (req, res, next) => {
  try {
    const data = await dnaService.updatePatternStatus(
      String(req.params.id),
      req.user!.id,
      req.body.status,
      req.body.userNotes
    );
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

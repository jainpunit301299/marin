import { Router } from 'express';
import { journalEntrySchema } from '@ptrm/shared';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { journalService } from './journal.service';

export const journalRouter = Router();

journalRouter.use(requireAuth);

journalRouter.get('/', async (req, res, next) => {
  try {
    const data = await journalService.listEntries(req.user!.id);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

journalRouter.post('/', validateBody(journalEntrySchema), async (req, res, next) => {
  try {
    const data = await journalService.createEntry(req.user!.id, req.body, req.ip);
    res.status(201).json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

journalRouter.put('/:id', validateBody(journalEntrySchema), async (req, res, next) => {
  try {
    const data = await journalService.updateEntry(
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

journalRouter.delete('/:id', async (req, res, next) => {
  try {
    await journalService.deleteEntry(String(req.params.id), req.user!.id, req.ip);
    res.json({ success: true, data: { deleted: true }, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

journalRouter.post('/:id/ai-review', async (req, res, next) => {
  try {
    const providerConfigId =
      typeof req.body?.providerConfigId === 'string' ? req.body.providerConfigId : undefined;
    const data = await journalService.requestAiReview(
      String(req.params.id),
      req.user!.id,
      providerConfigId,
      req.ip
    );
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

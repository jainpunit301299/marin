import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { auditService } from './audit.service';

export const auditRouter = Router();

auditRouter.use(requireAuth);

auditRouter.get('/', async (req, res, next) => {
  try {
    const page = Number(req.query.page ?? 1) || 1;
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 50) || 50));
    const data = await auditService.listUserLogs(req.user!.id, page, pageSize);
    res.json({
      success: true,
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

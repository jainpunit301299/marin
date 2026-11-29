import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { analyticsService } from './analytics.service';
import type {
  AdaptiveRiskMode,
  AnalyticsFilterQuery,
  StrategyType,
  TradeClassification,
} from '@ptrm/shared';

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth);

analyticsRouter.get('/report', async (req, res, next) => {
  try {
    const q = req.query;
    const filters: AnalyticsFilterQuery = {
      fromDate: typeof q.fromDate === 'string' && q.fromDate ? q.fromDate : undefined,
      toDate: typeof q.toDate === 'string' && q.toDate ? q.toDate : undefined,
      tradingPlanId:
        typeof q.tradingPlanId === 'string' && q.tradingPlanId ? q.tradingPlanId : undefined,
      strategyType:
        typeof q.strategyType === 'string' && q.strategyType
          ? (q.strategyType as StrategyType)
          : undefined,
      tradeClassification:
        typeof q.tradeClassification === 'string' && q.tradeClassification
          ? (q.tradeClassification as TradeClassification)
          : undefined,
      modeCategory:
        q.modeCategory === 'OPTIONS_BUYING' || q.modeCategory === 'DEFINED_RISK_SELLING'
          ? q.modeCategory
          : undefined,
      direction:
        q.direction === 'BULLISH' || q.direction === 'BEARISH' ? q.direction : undefined,
      outcome: q.outcome === 'WIN' || q.outcome === 'LOSS' ? q.outcome : undefined,
      riskMode:
        typeof q.riskMode === 'string' && q.riskMode
          ? (q.riskMode as AdaptiveRiskMode)
          : undefined,
    };

    const data = await analyticsService.getReport(req.user!.id, filters);
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

analyticsRouter.get('/trades/:id', async (req, res, next) => {
  try {
    const data = await analyticsService.getTradeDrillDown(req.user!.id, String(req.params.id));
    res.json({ success: true, data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

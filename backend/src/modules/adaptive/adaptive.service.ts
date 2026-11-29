import { ValidationError } from '../../utils/errors';
import {
  getISTDateString,
  getStartOfMonthIST,
  getStartOfWeekIST,
} from '../../utils/ist';
import { auditService } from '../audit/audit.service';
import { journalRepo } from '../journal/journal.repo';
import { paperRepo } from '../paper-trading/paper.repo';
import { plansRepo } from '../plans/plans.repo';
import { calculateAggregateOpenRisk } from '../risk/spread.calculator';
import { settingsRepo } from '../settings/settings.repo';
import { adaptiveRepo } from './adaptive.repo';
import { computeAdaptiveRecommendation } from './adaptive.engine';
import { analyzePersonalPerformance } from './performance.analyzer';
import type {
  AdaptiveEvaluateInput,
  AdaptiveRecommendation,
  AdaptiveRiskSettings,
  PersonalPerformanceReport,
} from '../../shared';

export const adaptiveService = {
  getSettings(userId: string): Promise<AdaptiveRiskSettings> {
    return adaptiveRepo.getOrCreateSettings(userId);
  },

  async updateSettings(
    userId: string,
    input: Omit<AdaptiveRiskSettings, 'id' | 'userId' | 'updatedAt'>,
    ipAddress?: string
  ): Promise<AdaptiveRiskSettings> {
    const updated = await adaptiveRepo.upsertSettings(userId, input);
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'ADAPTIVE_SETTINGS_UPDATED',
      resourceType: 'ADAPTIVE_SETTINGS',
      resourceId: updated.id,
      metadata: {
        riskMode: updated.riskMode,
        minReliableSampleSize: updated.minReliableSampleSize,
        minRequiredRrDefault: updated.minRequiredRrDefault,
      },
      ipAddress,
    });
    return updated;
  },

  async getPerformanceReport(userId: string): Promise<PersonalPerformanceReport> {
    const [settings, positions, orders, journals] = await Promise.all([
      adaptiveRepo.getOrCreateSettings(userId),
      paperRepo.listPositions(userId),
      paperRepo.listOrders(userId, 200),
      journalRepo.listByUser(userId),
    ]);
    return analyzePersonalPerformance(
      positions,
      orders,
      journals,
      settings.minReliableSampleSize
    );
  },

  getOutcomesDashboard(userId: string) {
    return adaptiveRepo.getOutcomesSummary(userId);
  },

  async evaluateTrade(
    userId: string,
    input: AdaptiveEvaluateInput,
    ipAddress?: string
  ): Promise<AdaptiveRecommendation> {
    const today = getISTDateString();
    const weekStart = getStartOfWeekIST(today);
    const monthStart = getStartOfMonthIST(today);

    const [
      settings,
      fallbackProfile,
      activePlan,
      snapshot,
      positions,
      orders,
      journals,
      weeklyPnl,
      monthlyPnl,
      cumulativePnl,
    ] = await Promise.all([
      adaptiveRepo.getOrCreateSettings(userId),
      settingsRepo.findActiveByUser(userId),
      input.tradingPlanId
        ? plansRepo.findByIdAndUser(input.tradingPlanId, userId)
        : plansRepo.findActiveByUser(userId),
      paperRepo.getOrCreateDailySnapshot(userId, today),
      paperRepo.listPositions(userId),
      paperRepo.listOrders(userId, 200),
      journalRepo.listByUser(userId),
      paperRepo.getPeriodRealizedPnl(userId, weekStart, today),
      paperRepo.getPeriodRealizedPnl(userId, monthStart, today),
      paperRepo.getCumulativeRealizedPnl(userId),
    ]);

    if (input.tradingPlanId && !activePlan) {
      throw new ValidationError('Referenced tradingPlanId does not belong to current user.');
    }

    const openPositions = positions.filter((p) => p.isOpen);
    const openRisk = calculateAggregateOpenRisk(
      openPositions,
      activePlan?.config?.capitalRisk.costs
    );
    const openUnrealized = openPositions.reduce((acc, p) => acc + p.unrealizedPnl, 0);

    const performance = analyzePersonalPerformance(
      positions,
      orders,
      journals,
      settings.minReliableSampleSize
    );

    const recommendation = computeAdaptiveRecommendation({
      input,
      settings,
      activePlan,
      fallbackProfile,
      snapshot,
      openPositionsCount: openPositions.length,
      currentOpenRiskAmount: openRisk,
      currentOpenUnrealizedPnl: openUnrealized,
      weeklyRealizedPnl: weeklyPnl,
      monthlyRealizedPnl: monthlyPnl,
      cumulativeRealizedPnl: cumulativePnl,
      performance,
    });

    await adaptiveRepo.saveSnapshot(
      userId,
      activePlan?.id ?? null,
      input as unknown as Record<string, unknown>,
      recommendation
    );

    await auditService.record({
      userId,
      actorType: 'SYSTEM',
      action: 'ADAPTIVE_RR_EVALUATED',
      resourceType: 'ADAPTIVE_RECOMMENDATION',
      resourceId: recommendation.recommendationId,
      metadata: {
        symbol: input.symbol,
        decision: recommendation.decision,
        riskMode: recommendation.riskMode,
        suggestedQuantity: recommendation.suggestedQuantity,
        suggestedRiskAmount: recommendation.suggestedRiskAmount,
        algorithmVersion: recommendation.algorithmVersion,
      },
      ipAddress,
    });

    return recommendation;
  },
};

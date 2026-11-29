import { NotFoundError } from '../../utils/errors';
import { adaptiveRepo } from '../adaptive/adaptive.repo';
import { auditRepo } from '../audit/audit.repo';
import { journalRepo } from '../journal/journal.repo';
import { paperRepo } from '../paper-trading/paper.repo';
import { plansRepo } from '../plans/plans.repo';
import { computeAdvancedAnalytics } from './analytics.calculator';
import type {
  AdvancedAnalyticsReport,
  AnalyticsFilterQuery,
  TradeDrillDownDetail,
} from '@ptrm/shared';
import { dnaRepo } from '../dna/dna.repo';

export const analyticsService = {
  async getReport(userId: string, filters: AnalyticsFilterQuery): Promise<AdvancedAnalyticsReport> {
    const [positions, orders, plans, journals, outcomes, auditRes] = await Promise.all([
      paperRepo.listPositions(userId),
      paperRepo.listOrders(userId, 200),
      plansRepo.listByUser(userId),
      journalRepo.listByUser(userId),
      adaptiveRepo.getOutcomesSummary(userId),
      auditRepo.listByUser(userId, 200, 0),
    ]);

    return computeAdvancedAnalytics({
      positions,
      orders,
      plans,
      journals,
      recommendations: outcomes.recentSnapshots,
      auditLogs: auditRes.items,
      filters,
    });
  },

  async getTradeDrillDown(userId: string, positionId: string): Promise<TradeDrillDownDetail> {
    const pos = await paperRepo.findPositionByIdAndUser(positionId, userId);
    if (!pos) {
      throw new NotFoundError('Trade / position not found');
    }

    const report = await this.getReport(userId, {});
    const trade = report.trades.find((t) => t.id === positionId);
    if (!trade) {
      throw new NotFoundError('Closed trade record not found in analytics');
    }

    const [journals, screenshots, outcomes, auditRes, aiHistory] = await Promise.all([
      journalRepo.listByUser(userId),
      dnaRepo.listScreenshotsByPosition(userId, positionId),
      adaptiveRepo.getOutcomesSummary(userId),
      auditRepo.listByUser(userId, 200, 0),
      dnaRepo.listFeedbackByTarget(userId, positionId),
    ]);

    const matchingJournals = journals.filter(
      (j) =>
        j.paperPositionId === positionId ||
        j.entryDate === pos.openedAt.slice(0, 10)
    );

    const matchingSnapshot =
      outcomes.recentSnapshots.find(
        (s) => String(s.inputs.symbol ?? '') === pos.symbol && s.createdAt.slice(0, 10) === pos.openedAt.slice(0, 10)
      ) ?? null;

    const profitProtectionEvents = auditRes.items
      .filter((a) => a.resourceId === positionId || a.action.includes('PROFIT_PROTECTION'))
      .slice(0, 10)
      .map((a) => ({
        timestamp: a.createdAt,
        action: a.action,
        metadata: a.metadata,
      }));

    const ruleViolations = auditRes.items
      .filter(
        (a) =>
          (a.action.includes('REJECTED') || a.action.includes('LOCKED')) &&
          a.createdAt.slice(0, 10) === pos.openedAt.slice(0, 10)
      )
      .slice(0, 10)
      .map((a) => ({
        timestamp: a.createdAt,
        action: a.action,
        metadata: a.metadata,
      }));

    return {
      trade,
      journalEntries: matchingJournals.map((j) => ({
        id: j.id,
        entryDate: j.entryDate,
        title: j.title,
        setupTag: j.setupTag,
        emotionTag: j.emotionTag,
        ruleAdherence: j.ruleAdherence,
        marketContext: j.marketContext ?? null,
        userReasoning: j.userReasoning ?? null,
        whatWentRight: j.whatWentRight ?? null,
        whatWentWrong: j.whatWentWrong ?? null,
        lessonsLearned: j.lessonsLearned ?? null,
        notes: j.notes,
        behaviorTags: j.behaviorTags ?? [],
      })),
      screenshots,
      riskSnapshot: matchingSnapshot ? (matchingSnapshot.outputs as unknown as Record<string, unknown>) : null,
      profitProtectionEvents,
      ruleViolations,
      aiFeedbackHistory: aiHistory,
    };
  },
};

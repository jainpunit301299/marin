import { NotFoundError, ValidationError } from '../../utils/errors';
import { auditService } from '../audit/audit.service';
import { auditRepo } from '../audit/audit.repo';
import { journalRepo } from '../journal/journal.repo';
import { paperRepo } from '../paper-trading/paper.repo';
import { computeAdvancedAnalytics } from '../analytics/analytics.calculator';
import { adaptiveRepo } from '../adaptive/adaptive.repo';
import { plansRepo } from '../plans/plans.repo';
import { detectInferredBehaviours } from './behaviour.detector';
import { dnaRepo } from './dna.repo';
import type {
  DnaLearningCategory,
  DnaLearningStatus,
  FeedbackDecisionStatus,
  MarketBias,
  PatternStatus,
  ScreenshotCategory,
  StrategyType,
  TradingDnaOverview,
  TradingRuleCategory,
} from '../../shared';

export const dnaService = {
  async getOverview(userId: string): Promise<TradingDnaOverview> {
    const [rules, setups, learningItems, positions, orders, plans, journals, outcomes, auditRes] =
      await Promise.all([
        dnaRepo.listRules(userId),
        dnaRepo.listSetups(userId),
        dnaRepo.listLearningItems(userId),
        paperRepo.listPositions(userId),
        paperRepo.listOrders(userId, 200),
        plansRepo.listByUser(userId),
        journalRepo.listByUser(userId),
        adaptiveRepo.getOutcomesSummary(userId),
        auditRepo.listByUser(userId, 200, 0),
      ]);

    const analytics = computeAdvancedAnalytics({
      positions,
      orders,
      plans,
      journals,
      recommendations: outcomes.recentSnapshots,
      auditLogs: auditRes.items,
      filters: {},
    });

    // Enrich each setup with real historical metrics from linked journals or setup name match
    const enrichedSetups = setups.map((s) => {
      const matchingTrades = analytics.trades.filter(
        (t) =>
          (t.setupTag && t.setupTag.toLowerCase() === s.name.toLowerCase()) ||
          journals.some((j) => j.setupId === s.id && j.paperPositionId === t.id)
      );
      const wins = matchingTrades.filter((t) => t.netPnl > 0).length;
      const netPnl = Number(matchingTrades.reduce((a, t) => a + t.netPnl, 0).toFixed(2));
      const rVals = matchingTrades
        .map((t) => t.rMultiple)
        .filter((r): r is number => r !== null);

      return {
        ...s,
        performanceStats: {
          sampleSize: matchingTrades.length,
          winRatePct:
            matchingTrades.length > 0
              ? Number(((wins / matchingTrades.length) * 100).toFixed(2))
              : null,
          expectancy:
            matchingTrades.length > 0
              ? Number((netPnl / matchingTrades.length).toFixed(2))
              : null,
          avgRMultiple:
            rVals.length > 0
              ? Number((rVals.reduce((a, b) => a + b, 0) / rVals.length).toFixed(2))
              : null,
          netPnl,
        },
      };
    });

    const verifiedRules = rules.filter((r) => r.approvalStatus === 'APPROVED' && r.isActive);
    const draftOrInactiveRules = rules.filter(
      (r) => !(r.approvalStatus === 'APPROVED' && r.isActive)
    );
    const inferredBehaviours = detectInferredBehaviours(
      analytics.trades,
      journals,
      auditRes.items
    );

    return {
      verifiedRules,
      draftOrInactiveRules,
      setups: enrichedSetups,
      learningItems,
      inferredBehaviours,
      stats: {
        approvedRulesCount: verifiedRules.length,
        setupsCount: enrichedSetups.length,
        observationsCount: learningItems.filter(
          (i) => i.learningCategory === 'STATISTICAL_OBSERVATION'
        ).length,
        hypothesesCount: learningItems.filter(
          (i) => i.learningCategory === 'UNVERIFIED_HYPOTHESIS'
        ).length,
        mistakesCount: learningItems.filter((i) => i.learningCategory === 'COMMON_MISTAKE').length,
        experimentsCount: learningItems.filter((i) => i.learningCategory === 'EXPERIMENT').length,
      },
    };
  },

  async createRule(
    userId: string,
    input: {
      title: string;
      description: string;
      category: TradingRuleCategory;
      conditions: string[];
      setupId?: string | null;
      strategyType?: StrategyType | null;
      isActive: boolean;
    },
    ipAddress?: string
  ) {
    if (input.setupId) {
      const setup = await dnaRepo.findSetupByIdAndUser(input.setupId, userId);
      if (!setup) throw new ValidationError('Referenced setupId does not belong to current user.');
    }
    const rule = await dnaRepo.createRule(userId, input);
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'TRADING_RULE_CREATED',
      resourceType: 'TRADING_RULE',
      resourceId: rule.id,
      metadata: { category: rule.category, version: rule.version },
      ipAddress,
    });
    return rule;
  },

  async createRuleRevision(
    id: string,
    userId: string,
    input: {
      title: string;
      description: string;
      category: TradingRuleCategory;
      conditions: string[];
      setupId?: string | null;
      strategyType?: StrategyType | null;
      isActive: boolean;
    },
    ipAddress?: string
  ) {
    const existing = await dnaRepo.findRuleByIdAndUser(id, userId);
    if (!existing) throw new NotFoundError('Trading rule not found');

    // New edits create a new DRAFT version requiring explicit user approval
    const revised = await dnaRepo.createRule(userId, {
      ...input,
      ruleGroupId: existing.ruleGroupId,
      version: existing.version + 1,
    });
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'TRADING_RULE_REVISED',
      resourceType: 'TRADING_RULE',
      resourceId: revised.id,
      metadata: { ruleGroupId: revised.ruleGroupId, version: revised.version },
      ipAddress,
    });
    return revised;
  },

  async approveRule(id: string, userId: string, ipAddress?: string) {
    const existing = await dnaRepo.findRuleByIdAndUser(id, userId);
    if (!existing) throw new NotFoundError('Trading rule not found');
    await dnaRepo.deprecatePriorVersions(userId, existing.ruleGroupId, id);
    const approved = await dnaRepo.setRuleApproval(id, userId, 'APPROVED', true);
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'TRADING_RULE_APPROVED',
      resourceType: 'TRADING_RULE',
      resourceId: id,
      metadata: { version: existing.version },
      ipAddress,
    });
    return approved!;
  },

  async deactivateRule(id: string, userId: string, ipAddress?: string) {
    const existing = await dnaRepo.findRuleByIdAndUser(id, userId);
    if (!existing) throw new NotFoundError('Trading rule not found');
    const updated = await dnaRepo.setRuleApproval(id, userId, existing.approvalStatus, false);
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'TRADING_RULE_DEACTIVATED',
      resourceType: 'TRADING_RULE',
      resourceId: id,
      ipAddress,
    });
    return updated!;
  },

  // --- SETUPS ---
  async createSetup(
    userId: string,
    input: {
      name: string;
      description: string;
      direction: MarketBias;
      entryConditions: string;
      confirmationConditions: string;
      invalidations: string;
      stopLossMethodology: string;
      targetMethodology: string;
      preferredMarketConditions: string;
      avoidConditions: string;
      associatedStrategies: StrategyType[];
      associatedRuleIds: string[];
      referenceImages: string[];
      notes: string;
    }
  ) {
    return dnaRepo.createSetup(userId, input);
  },

  async updateSetup(
    id: string,
    userId: string,
    input: Parameters<typeof dnaRepo.updateSetup>[2]
  ) {
    const updated = await dnaRepo.updateSetup(id, userId, input);
    if (!updated) throw new NotFoundError('Trading setup not found');
    return updated;
  },

  async deleteSetup(id: string, userId: string) {
    const ok = await dnaRepo.deleteSetup(id, userId);
    if (!ok) throw new NotFoundError('Trading setup not found');
  },

  // --- LEARNING ITEMS ---
  createLearningItem(
    userId: string,
    input: {
      learningCategory: DnaLearningCategory;
      title: string;
      description: string;
      status: DnaLearningStatus;
      supportingTradeIds: string[];
      metrics: Record<string, unknown>;
      sampleSize: number;
      confidenceLabel?: string | null;
      userCorrected: boolean;
    }
  ) {
    return dnaRepo.createLearningItem(userId, {
      ...input,
      sourceType: 'USER',
    });
  },

  async updateLearningItem(
    id: string,
    userId: string,
    input: Parameters<typeof dnaRepo.updateLearningItem>[2]
  ) {
    const updated = await dnaRepo.updateLearningItem(id, userId, input);
    if (!updated) throw new NotFoundError('Learning item not found');
    return updated;
  },

  async deleteLearningItem(id: string, userId: string) {
    const ok = await dnaRepo.deleteLearningItem(id, userId);
    if (!ok) throw new NotFoundError('Learning item not found');
  },

  // --- SCREENSHOTS ---
  listScreenshots(userId: string, journalEntryId?: string, paperPositionId?: string) {
    if (journalEntryId) return dnaRepo.listScreenshotsByJournal(userId, journalEntryId);
    if (paperPositionId) return dnaRepo.listScreenshotsByPosition(userId, paperPositionId);
    return dnaRepo.listScreenshots(userId);
  },

  async addScreenshot(
    userId: string,
    input: {
      journalEntryId?: string | null;
      paperPositionId?: string | null;
      category: ScreenshotCategory;
      mimeType: string;
      imageDataUrl: string;
      caption?: string | null;
    }
  ) {
    if (input.journalEntryId) {
      const j = await journalRepo.findByIdAndUser(input.journalEntryId, userId);
      if (!j) throw new ValidationError('Referenced journalEntryId does not belong to user.');
    }
    if (input.paperPositionId) {
      const p = await paperRepo.findPositionByIdAndUser(input.paperPositionId, userId);
      if (!p) throw new ValidationError('Referenced paperPositionId does not belong to user.');
    }
    return dnaRepo.addScreenshot(userId, {
      journalEntryId: input.journalEntryId ?? null,
      paperPositionId: input.paperPositionId ?? null,
      category: input.category,
      mimeType: input.mimeType,
      imageDataUrl: input.imageDataUrl,
      caption: input.caption ?? null,
    });
  },

  async deleteScreenshot(id: string, userId: string) {
    const ok = await dnaRepo.deleteScreenshot(id, userId);
    if (!ok) throw new NotFoundError('Screenshot not found');
  },

  // --- FEEDBACK & PATTERNS ---
  listFeedbackHistory(userId: string) {
    return dnaRepo.listFeedback(userId);
  },

  async respondToFeedback(
    id: string,
    userId: string,
    input: {
      decisionStatus: FeedbackDecisionStatus;
      userResponse?: string | null;
      linkedRuleIds?: string[];
      linkedLearningIds?: string[];
    }
  ) {
    const updated = await dnaRepo.updateFeedbackDecision(id, userId, input);
    if (!updated) throw new NotFoundError('Feedback record not found');
    return updated;
  },

  listPatterns(userId: string) {
    return dnaRepo.listDiscoveredPatterns(userId);
  },

  async updatePatternStatus(
    id: string,
    userId: string,
    status: PatternStatus,
    userNotes?: string | null
  ) {
    const updated = await dnaRepo.updatePatternStatus(id, userId, status, userNotes ?? null);
    if (!updated) throw new NotFoundError('Discovered pattern not found');
    return updated;
  },
};

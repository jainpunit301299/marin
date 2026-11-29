import { ValidationError } from '../../utils/errors';
import { analyticsService } from '../analytics/analytics.service';
import { auditRepo } from '../audit/audit.repo';
import { auditService } from '../audit/audit.service';
import { dnaRepo } from '../dna/dna.repo';
import { dnaService } from '../dna/dna.service';
import { journalRepo } from '../journal/journal.repo';
import { paperRepo } from '../paper-trading/paper.repo';
import { plansRepo } from '../plans/plans.repo';
import { aiProviderRegistry } from './ai.registry';
import { aiRepo } from './ai.repo';
import { aiService } from './ai.service';
import type {
  AIAttachment,
  AICapability,
  AIFeedbackRecord,
  CoachAnalysisType,
} from '@ptrm/shared';

function getISTDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function stripDataUrlPrefix(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

export interface RunCoachInput {
  providerConfigId?: string;
  analysisType: Exclude<CoachAnalysisType, 'JOURNAL_REVIEW'>;
  tradeId?: string;
  reviewDate?: string;
  weekStartDate?: string;
  includeScreenshots: boolean;
  userNotes?: string;
}

export const coachService = {
  async runCoachAnalysis(
    userId: string,
    input: RunCoachInput,
    ipAddress?: string
  ): Promise<AIFeedbackRecord> {
    const [dnaOverview, analyticsReport, activePlan] = await Promise.all([
      dnaService.getOverview(userId),
      analyticsService.getReport(userId, {}),
      plansRepo.findActiveByUser(userId),
    ]);

    const approvedRules = dnaOverview.verifiedRules.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      version: r.version,
    }));

    let task: AICapability = 'risk_feedback';
    let targetRefId: string | null = null;
    let reviewPeriod: string | null = null;
    let prompt = '';
    let snapshot: Record<string, unknown> = {};
    let attachments: AIAttachment[] = [];
    let screenshotStatus: AIFeedbackRecord['screenshotAnalysisStatus'] = 'NO_SCREENSHOTS';

    if (input.analysisType === 'TRADE_COACH') {
      if (!input.tradeId) {
        throw new ValidationError('tradeId is required for TRADE_COACH analysis.');
      }
      task = 'trade_review';
      targetRefId = input.tradeId;
      const drill = await analyticsService.getTradeDrillDown(userId, input.tradeId);
      const similar = analyticsReport.trades
        .filter((t) => t.id !== drill.trade.id && t.strategyType === drill.trade.strategyType)
        .slice(-10);

      snapshot = {
        trade: drill.trade,
        activePlanTitle: activePlan?.title ?? null,
        approvedRules,
        journalEntries: drill.journalEntries,
        similarHistoricalTradesCount: similar.length,
        similarHistoricalTrades: similar,
        riskSnapshot: drill.riskSnapshot,
        ruleViolations: drill.ruleViolations,
        inferredBehaviours: dnaOverview.inferredBehaviours,
        userNotes: input.userNotes ?? null,
      };

      if (input.includeScreenshots && drill.screenshots.length > 0) {
        // Resolve selected provider vision capability
        const configs = await aiRepo.listByUser(userId);
        const enabled = configs.filter((c) => c.isEnabled);
        const chosen = input.providerConfigId
          ? enabled.find((c) => c.id === input.providerConfigId)
          : enabled.find((c) => c.isDefault) ?? enabled[0];
        const adapter = chosen ? aiProviderRegistry.get(chosen.providerId) : null;

        if (adapter?.capabilities.supportsVision) {
          attachments = drill.screenshots.slice(0, 4).map((s) => ({
            mimeType: s.mimeType,
            base64Data: stripDataUrlPrefix(s.imageDataUrl),
            caption: s.caption ?? s.category,
          }));
          screenshotStatus = 'INCLUDED';
        } else {
          screenshotStatus = 'UNSUPPORTED_BY_PROVIDER';
        }
      }

      prompt = [
        'Perform a structured Trade-by-Trade Coaching review for an Indian options paper trade.',
        'Structure your response strictly into 5 labeled sections:',
        '1. FACTS FROM LOGGED DATA',
        '2. STATISTICAL EVIDENCE (include exact sample sizes & warn if small)',
        '3. POSSIBLE INTERPRETATIONS',
        '4. RECOMMENDATIONS (advisory only; never suggest bypassing Risk Engine)',
        '5. UNKNOWN / MISSING INFORMATION (explicitly note missing market/candle context or missing screenshots)',
        screenshotStatus === 'UNSUPPORTED_BY_PROVIDER'
          ? 'Note: Screenshots were attached by the trader but screenshot vision is unsupported by the selected provider.'
          : '',
      ]
        .filter(Boolean)
        .join('\n');
    } else if (input.analysisType === 'DAILY_REVIEW') {
      task = 'journal_analysis';
      const targetDate = input.reviewDate ?? getISTDateString();
      reviewPeriod = targetDate;

      const [dayReport, snapshotRow, journals, auditRes] = await Promise.all([
        analyticsService.getReport(userId, { fromDate: targetDate, toDate: targetDate }),
        paperRepo.getOrCreateDailySnapshot(userId, targetDate),
        journalRepo.listByUser(userId),
        auditRepo.listByUser(userId, 100, 0),
      ]);

      const dayJournals = journals.filter((j) => j.entryDate === targetDate);
      const dayAudits = auditRes.items.filter((a) => a.createdAt.slice(0, 10) === targetDate);

      snapshot = {
        date: targetDate,
        kpis: dayReport.kpis,
        byClassification: dayReport.breakdowns.byClassification,
        giveback: dayReport.giveback,
        dailySnapshot: snapshotRow,
        approvedRules,
        journals: dayJournals,
        auditHighlights: dayAudits.slice(0, 20),
        userNotes: input.userNotes ?? null,
      };

      prompt = [
        `Perform a Daily Trading Review for ${targetDate} (IST).`,
        'Do NOT judge the day solely by profit or loss — evaluate risk discipline, primary vs counter-directional adherence, overtrading, and profit giveback.',
        'Clearly separate: (1) Logged Facts, (2) Statistical Context, (3) Execution Mistakes & Strengths, (4) Actionable Improvements for Next Session, (5) Unknowns.',
      ].join('\n');
    } else if (input.analysisType === 'WEEKLY_REVIEW') {
      task = 'strategy_analysis';
      const endDate = input.reviewDate ?? getISTDateString();
      const startObj = new Date(`${endDate}T00:00:00Z`);
      startObj.setUTCDate(startObj.getUTCDate() - 6);
      const startDate = input.weekStartDate ?? startObj.toISOString().slice(0, 10);
      reviewPeriod = `${startDate} to ${endDate}`;

      const weekReport = await analyticsService.getReport(userId, {
        fromDate: startDate,
        toDate: endDate,
      });

      snapshot = {
        period: reviewPeriod,
        kpis: weekReport.kpis,
        dailyEquityCurve: weekReport.dailyEquityCurve,
        byStrategy: weekReport.breakdowns.byStrategy,
        byClassification: weekReport.breakdowns.byClassification,
        slDiscipline: weekReport.breakdowns.slDiscipline,
        ruleViolationsCount: weekReport.breakdowns.ruleViolationsCount,
        approvedRules,
        inferredBehaviours: dnaOverview.inferredBehaviours,
        userNotes: input.userNotes ?? null,
      };

      prompt = [
        `Perform a Weekly Trading Review for ${reviewPeriod}.`,
        'Cover weekly P&L & drawdown, strategy & classification breakdown, best/worst executions, rule violations, emerging Trading DNA patterns, suggested experiments (do not auto-approve rules), and next week focus.',
      ].join('\n');
    } else if (input.analysisType === 'BEHAVIOURAL_ANALYSIS') {
      task = 'risk_feedback';
      reviewPeriod = 'ALL_HISTORY';
      snapshot = {
        overallKpis: analyticsReport.kpis,
        inferredBehaviours: dnaOverview.inferredBehaviours,
        byClassification: analyticsReport.breakdowns.byClassification,
        slDiscipline: analyticsReport.breakdowns.slDiscipline,
        targetAchievement: analyticsReport.breakdowns.targetAchievement,
        lossRecoveryStats: analyticsReport.breakdowns.lossRecoveryStats,
        approvedRules,
        userNotes: input.userNotes ?? null,
      };

      prompt = [
        'Perform an objective Behavioural Pattern Analysis from logged paper-trading actions.',
        'Cite supporting trade counts and confidence levels. Do NOT treat correlation as causation or fabricate emotional states.',
        'Separate Logged Evidence, Inferred Patterns, Limitations/Sample Gaps, and Corrective Experiments.',
      ].join('\n');
    } else {
      // PATTERN_DISCOVERY
      task = 'strategy_analysis';
      reviewPeriod = 'ALL_HISTORY';
      snapshot = {
        overallKpis: analyticsReport.kpis,
        byStrategy: analyticsReport.breakdowns.byStrategy,
        bySession: analyticsReport.breakdowns.bySession,
        byDayOfWeek: analyticsReport.breakdowns.byDayOfWeek,
        bySetup: analyticsReport.breakdowns.bySetup,
        tradesSample: analyticsReport.trades.slice(-50),
        userNotes: input.userNotes ?? null,
      };

      prompt = [
        'Discover up to 3 candidate statistical/execution patterns from these historical paper trades.',
        'Return a JSON block at the end under ```json {"patterns":[{"title":"...","description":"...","supportingTradeIds":["..."],"sampleSize":0,"confidenceNotes":"..."}]} ```.',
        'Clearly warn about sample size limitations. Never auto-modify Risk Engine or approved rules.',
      ].join('\n');
    }

    const aiResp = await aiService.analyze(
      userId,
      {
        task,
        providerConfigId: input.providerConfigId,
        prompt,
        context: snapshot,
        attachments: attachments.length > 0 ? attachments : undefined,
      },
      ipAddress
    );

    const record = await dnaRepo.saveFeedback(userId, {
      providerId: aiResp.providerId,
      modelId: aiResp.modelId,
      analysisType: input.analysisType,
      targetRefId,
      reviewPeriod,
      inputSnapshot: snapshot,
      feedbackText: aiResp.summary,
      structuredRecommendations: {
        usage: aiResp.usage ?? null,
        screenshotAnalysisStatus: screenshotStatus,
      },
    });

    // If PATTERN_DISCOVERY returned structured JSON patterns, persist them strictly as UNVERIFIED
    if (input.analysisType === 'PATTERN_DISCOVERY') {
      const jsonMatch = aiResp.summary.match(/```json\s*([\s\S]*?)```/i);
      if (jsonMatch?.[1]) {
        try {
          const parsed = JSON.parse(jsonMatch[1]) as {
            patterns?: Array<{
              title?: string;
              description?: string;
              supportingTradeIds?: string[];
              sampleSize?: number;
              confidenceNotes?: string;
            }>;
          };
          for (const p of (parsed.patterns ?? []).slice(0, 5)) {
            if (p.title && p.description) {
              await dnaRepo.saveDiscoveredPattern(userId, {
                feedbackId: record.id,
                title: p.title.slice(0, 160),
                description: p.description,
                supportingTradeIds: Array.isArray(p.supportingTradeIds) ? p.supportingTradeIds : [],
                sampleSize: Number(p.sampleSize ?? 0),
                metrics: {},
                confidenceNotes: p.confidenceNotes ?? 'Requires user verification.',
              });
            }
          }
        } catch {
          // Non-JSON prose fallback is still preserved in feedbackText
        }
      }
    }

    await auditService.record({
      userId,
      actorType: 'AI',
      action: 'AI_COACH_REVIEW_SAVED',
      resourceType: 'AI_FEEDBACK',
      resourceId: record.id,
      metadata: {
        analysisType: input.analysisType,
        providerId: record.providerId,
        modelId: record.modelId,
        screenshotAnalysisStatus: screenshotStatus,
      },
      ipAddress,
    });

    return {
      ...record,
      screenshotAnalysisStatus: screenshotStatus,
    };
  },
};

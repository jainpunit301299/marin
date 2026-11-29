import { NotFoundError, ValidationError } from '../../utils/errors';
import { aiService } from '../ai/ai.service';
import { auditService } from '../audit/audit.service';
import { dnaRepo } from '../dna/dna.repo';
import { paperRepo } from '../paper-trading/paper.repo';
import { journalRepo, type JournalWriteData } from './journal.repo';
import type { RuleAdherence } from '../../shared';

interface JournalInput {
  paperOrderId?: string | null;
  paperPositionId?: string | null;
  setupId?: string | null;
  entryDate: string;
  title?: string | null;
  setupTag?: string | null;
  emotionTag?: string | null;
  ruleAdherence: RuleAdherence;
  pnlSnapshot?: number | null;
  marketContext?: string | null;
  userReasoning?: string | null;
  plannedEntry?: number | null;
  plannedSl?: number | null;
  plannedTarget?: number | null;
  whatWentRight?: string | null;
  whatWentWrong?: string | null;
  lessonsLearned?: string | null;
  linkedRuleIds?: string[];
  linkedHypothesisIds?: string[];
  behaviorTags?: string[];
  notes: string;
}

function normalizeWriteData(input: JournalInput): JournalWriteData {
  return {
    paperOrderId: input.paperOrderId ?? null,
    paperPositionId: input.paperPositionId ?? null,
    setupId: input.setupId ?? null,
    entryDate: input.entryDate,
    title: input.title ?? null,
    setupTag: input.setupTag ?? null,
    emotionTag: input.emotionTag ?? null,
    ruleAdherence: input.ruleAdherence,
    pnlSnapshot: input.pnlSnapshot ?? null,
    marketContext: input.marketContext ?? null,
    userReasoning: input.userReasoning ?? null,
    plannedEntry: input.plannedEntry ?? null,
    plannedSl: input.plannedSl ?? null,
    plannedTarget: input.plannedTarget ?? null,
    whatWentRight: input.whatWentRight ?? null,
    whatWentWrong: input.whatWentWrong ?? null,
    lessonsLearned: input.lessonsLearned ?? null,
    linkedRuleIds: input.linkedRuleIds ?? [],
    linkedHypothesisIds: input.linkedHypothesisIds ?? [],
    behaviorTags: input.behaviorTags ?? [],
    notes: input.notes,
  };
}

async function verifyJournalRefs(userId: string, input: JournalInput): Promise<void> {
  if (input.paperOrderId) {
    const order = await paperRepo.findOrderByIdAndUser(input.paperOrderId, userId);
    if (!order) {
      throw new ValidationError('Referenced paperOrderId does not belong to current user.');
    }
  }
  if (input.paperPositionId) {
    const pos = await paperRepo.findPositionByIdAndUser(input.paperPositionId, userId);
    if (!pos) {
      throw new ValidationError('Referenced paperPositionId does not belong to current user.');
    }
  }
  if (input.setupId) {
    const setup = await dnaRepo.findSetupByIdAndUser(input.setupId, userId);
    if (!setup) {
      throw new ValidationError('Referenced setupId does not belong to current user.');
    }
  }
}

export const journalService = {
  listEntries(userId: string) {
    return journalRepo.listByUser(userId);
  },

  async createEntry(userId: string, input: JournalInput, ipAddress?: string) {
    await verifyJournalRefs(userId, input);
    const entry = await journalRepo.create(userId, normalizeWriteData(input));
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'JOURNAL_ENTRY_CREATED',
      resourceType: 'JOURNAL_ENTRY',
      resourceId: entry.id,
      metadata: { entryDate: entry.entryDate, ruleAdherence: entry.ruleAdherence },
      ipAddress,
    });
    return entry;
  },

  async updateEntry(id: string, userId: string, input: JournalInput, ipAddress?: string) {
    await verifyJournalRefs(userId, input);
    const updated = await journalRepo.update(id, userId, normalizeWriteData(input));
    if (!updated) throw new NotFoundError('Journal entry not found');
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'JOURNAL_ENTRY_UPDATED',
      resourceType: 'JOURNAL_ENTRY',
      resourceId: updated.id,
      ipAddress,
    });
    return updated;
  },

  async deleteEntry(id: string, userId: string, ipAddress?: string) {
    const removed = await journalRepo.remove(id, userId);
    if (!removed) throw new NotFoundError('Journal entry not found');
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'JOURNAL_ENTRY_DELETED',
      resourceType: 'JOURNAL_ENTRY',
      resourceId: id,
      ipAddress,
    });
  },

  async requestAiReview(
    id: string,
    userId: string,
    providerConfigId?: string,
    ipAddress?: string
  ) {
    const entry = await journalRepo.findByIdAndUser(id, userId);
    if (!entry) throw new NotFoundError('Journal entry not found');

    const analysis = await aiService.analyze(
      userId,
      {
        task: 'journal_analysis',
        providerConfigId,
        prompt:
          'Analyze this Indian options trading journal entry for risk discipline, setup quality, emotional bias, and one actionable improvement.',
        context: {
          entryDate: entry.entryDate,
          title: entry.title,
          setupTag: entry.setupTag,
          emotionTag: entry.emotionTag,
          ruleAdherence: entry.ruleAdherence,
          pnlSnapshot: entry.pnlSnapshot,
          marketContext: entry.marketContext,
          userReasoning: entry.userReasoning,
          whatWentRight: entry.whatWentRight,
          whatWentWrong: entry.whatWentWrong,
          lessonsLearned: entry.lessonsLearned,
          notes: entry.notes,
        },
      },
      ipAddress
    );

    const feedback = {
      providerId: analysis.providerId,
      modelId: analysis.modelId,
      summary: analysis.summary,
      generatedAt: analysis.generatedAt,
    };

    const updated = await journalRepo.saveAiFeedback(id, userId, feedback);
    return { entry: updated, analysis };
  },
};

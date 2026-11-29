import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { executeStatement, queryRows } from '../../db/pool';
import type {
  AIDiscoveredPattern,
  AIFeedbackRecord,
  AIProviderId,
  CoachAnalysisType,
  DnaLearningCategory,
  DnaLearningItem,
  DnaLearningStatus,
  FeedbackDecisionStatus,
  MarketBias,
  PatternStatus,
  RuleApprovalStatus,
  ScreenshotCategory,
  StrategyType,
  TradeScreenshot,
  TradingRule,
  TradingRuleCategory,
  TradingSetup,
} from '@ptrm/shared';

interface RuleRow extends RowDataPacket {
  id: string;
  user_id: string;
  rule_group_id: string;
  title: string;
  description: string;
  category: TradingRuleCategory;
  conditions_json: string | string[];
  setup_id: string | null;
  strategy_type: StrategyType | null;
  is_active: number;
  approval_status: RuleApprovalStatus;
  version: number;
  approved_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface SetupRow extends RowDataPacket {
  id: string;
  user_id: string;
  name: string;
  description: string;
  direction: MarketBias;
  entry_conditions: string | null;
  confirmation_conditions: string | null;
  invalidations: string | null;
  stop_loss_methodology: string | null;
  target_methodology: string | null;
  preferred_market_conditions: string | null;
  avoid_conditions: string | null;
  associated_strategies_json: string | StrategyType[];
  associated_rule_ids_json: string | string[];
  reference_images_json: string | string[];
  notes: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface LearningRow extends RowDataPacket {
  id: string;
  user_id: string;
  learning_category: DnaLearningCategory;
  title: string;
  description: string;
  source_type: 'USER' | 'SYSTEM_INFERRED' | 'AI_SUGGESTED';
  status: DnaLearningStatus;
  supporting_trade_ids_json: string | string[];
  metrics_json: string | Record<string, unknown>;
  sample_size: number;
  confidence_label: string | null;
  user_corrected: number;
  created_at: Date | string;
  updated_at: Date | string;
}

interface ScreenshotRow extends RowDataPacket {
  id: string;
  user_id: string;
  journal_entry_id: string | null;
  paper_position_id: string | null;
  category: ScreenshotCategory;
  mime_type: string;
  image_data_url: string;
  caption: string | null;
  created_at: Date | string;
}

interface FeedbackRow extends RowDataPacket {
  id: string;
  user_id: string;
  provider_id: AIProviderId;
  model_id: string;
  analysis_type: CoachAnalysisType;
  target_ref_id: string | null;
  review_period: string | null;
  input_snapshot_json: string | Record<string, unknown>;
  feedback_text: string;
  structured_recommendations_json: string | Record<string, unknown>;
  user_response: string | null;
  decision_status: FeedbackDecisionStatus;
  linked_rule_ids_json: string | string[];
  linked_learning_ids_json: string | string[];
  version: number;
  created_at: Date | string;
  updated_at: Date | string;
}

interface PatternRow extends RowDataPacket {
  id: string;
  user_id: string;
  feedback_id: string | null;
  title: string;
  description: string;
  supporting_trade_ids_json: string | string[];
  sample_size: number;
  metrics_json: string | Record<string, unknown>;
  confidence_notes: string | null;
  status: PatternStatus;
  user_notes: string | null;
  related_experiment_id: string | null;
  discovered_at: Date | string;
  updated_at: Date | string;
}

function parseJson<T>(val: string | T | null, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  return typeof val === 'string' ? (JSON.parse(val) as T) : val;
}

function mapRuleRow(r: RuleRow): TradingRule {
  return {
    id: r.id,
    userId: r.user_id,
    ruleGroupId: r.rule_group_id,
    title: r.title,
    description: r.description,
    category: r.category,
    conditions: parseJson<string[]>(r.conditions_json, []),
    setupId: r.setup_id,
    strategyType: r.strategy_type,
    isActive: Boolean(r.is_active),
    approvalStatus: r.approval_status,
    version: Number(r.version),
    approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

function mapSetupRow(r: SetupRow): TradingSetup {
  return {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    description: r.description,
    direction: r.direction,
    entryConditions: r.entry_conditions ?? '',
    confirmationConditions: r.confirmation_conditions ?? '',
    invalidations: r.invalidations ?? '',
    stopLossMethodology: r.stop_loss_methodology ?? '',
    targetMethodology: r.target_methodology ?? '',
    preferredMarketConditions: r.preferred_market_conditions ?? '',
    avoidConditions: r.avoid_conditions ?? '',
    associatedStrategies: parseJson<StrategyType[]>(r.associated_strategies_json, []),
    associatedRuleIds: parseJson<string[]>(r.associated_rule_ids_json, []),
    referenceImages: parseJson<string[]>(r.reference_images_json, []),
    notes: r.notes ?? '',
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

function mapLearningRow(r: LearningRow): DnaLearningItem {
  return {
    id: r.id,
    userId: r.user_id,
    learningCategory: r.learning_category,
    title: r.title,
    description: r.description,
    sourceType: r.source_type,
    status: r.status,
    supportingTradeIds: parseJson<string[]>(r.supporting_trade_ids_json, []),
    metrics: parseJson<Record<string, unknown>>(r.metrics_json, {}),
    sampleSize: Number(r.sample_size),
    confidenceLabel: r.confidence_label,
    userCorrected: Boolean(r.user_corrected),
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

function mapScreenshotRow(r: ScreenshotRow): TradeScreenshot {
  return {
    id: r.id,
    userId: r.user_id,
    journalEntryId: r.journal_entry_id,
    paperPositionId: r.paper_position_id,
    category: r.category,
    mimeType: r.mime_type,
    imageDataUrl: r.image_data_url,
    caption: r.caption,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

function mapFeedbackRow(r: FeedbackRow): AIFeedbackRecord {
  return {
    id: r.id,
    userId: r.user_id,
    providerId: r.provider_id,
    modelId: r.model_id,
    analysisType: r.analysis_type,
    targetRefId: r.target_ref_id,
    reviewPeriod: r.review_period,
    inputSnapshot: parseJson<Record<string, unknown>>(r.input_snapshot_json, {}),
    feedbackText: r.feedback_text,
    structuredRecommendations: parseJson<Record<string, unknown>>(
      r.structured_recommendations_json,
      {}
    ),
    userResponse: r.user_response,
    decisionStatus: r.decision_status,
    linkedRuleIds: parseJson<string[]>(r.linked_rule_ids_json, []),
    linkedLearningIds: parseJson<string[]>(r.linked_learning_ids_json, []),
    version: Number(r.version),
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

function mapPatternRow(r: PatternRow): AIDiscoveredPattern {
  return {
    id: r.id,
    userId: r.user_id,
    feedbackId: r.feedback_id,
    title: r.title,
    description: r.description,
    supportingTradeIds: parseJson<string[]>(r.supporting_trade_ids_json, []),
    sampleSize: Number(r.sample_size),
    metrics: parseJson<Record<string, unknown>>(r.metrics_json, {}),
    confidenceNotes: r.confidence_notes ?? '',
    status: r.status,
    userNotes: r.user_notes,
    relatedExperimentId: r.related_experiment_id,
    discoveredAt: new Date(r.discovered_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export const dnaRepo = {
  // --- RULES (versioned; only user-approved rules become verified DNA) ---
  async listRules(userId: string): Promise<TradingRule[]> {
    const rows = await queryRows<RuleRow[]>(
      `SELECT * FROM trading_rules WHERE user_id = ? ORDER BY updated_at DESC, version DESC`,
      [userId]
    );
    return rows.map(mapRuleRow);
  },

  async findRuleByIdAndUser(id: string, userId: string): Promise<TradingRule | null> {
    const rows = await queryRows<RuleRow[]>(
      `SELECT * FROM trading_rules WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    return rows[0] ? mapRuleRow(rows[0]) : null;
  },

  async createRule(
    userId: string,
    input: {
      ruleGroupId?: string;
      title: string;
      description: string;
      category: TradingRuleCategory;
      conditions: string[];
      setupId?: string | null;
      strategyType?: StrategyType | null;
      isActive: boolean;
      version?: number;
    }
  ): Promise<TradingRule> {
    const id = crypto.randomUUID();
    const ruleGroupId = input.ruleGroupId ?? id;
    await executeStatement(
      `INSERT INTO trading_rules
        (id, user_id, rule_group_id, title, description, category, conditions_json, setup_id, strategy_type, is_active, approval_status, version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?)`,
      [
        id,
        userId,
        ruleGroupId,
        input.title,
        input.description,
        input.category,
        JSON.stringify(input.conditions ?? []),
        input.setupId ?? null,
        input.strategyType ?? null,
        input.isActive ? 1 : 0,
        input.version ?? 1,
      ]
    );
    return (await this.findRuleByIdAndUser(id, userId))!;
  },

  async deprecatePriorVersions(userId: string, ruleGroupId: string, exceptId: string): Promise<void> {
    await executeStatement(
      `UPDATE trading_rules SET is_active = 0, approval_status = CASE WHEN approval_status = 'APPROVED' THEN 'DEPRECATED' ELSE approval_status END
       WHERE user_id = ? AND rule_group_id = ? AND id <> ?`,
      [userId, ruleGroupId, exceptId]
    );
  },

  async setRuleApproval(
    id: string,
    userId: string,
    approvalStatus: RuleApprovalStatus,
    isActive: boolean
  ): Promise<TradingRule | null> {
    await executeStatement(
      `UPDATE trading_rules SET
        approval_status = ?,
        is_active = ?,
        approved_at = CASE WHEN ? = 'APPROVED' THEN CURRENT_TIMESTAMP(3) ELSE approved_at END
       WHERE id = ? AND user_id = ?`,
      [approvalStatus, isActive ? 1 : 0, approvalStatus, id, userId]
    );
    return this.findRuleByIdAndUser(id, userId);
  },

  // --- SETUPS ---
  async listSetups(userId: string): Promise<TradingSetup[]> {
    const rows = await queryRows<SetupRow[]>(
      `SELECT * FROM trading_setups WHERE user_id = ? ORDER BY updated_at DESC`,
      [userId]
    );
    return rows.map(mapSetupRow);
  },

  async findSetupByIdAndUser(id: string, userId: string): Promise<TradingSetup | null> {
    const rows = await queryRows<SetupRow[]>(
      `SELECT * FROM trading_setups WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    return rows[0] ? mapSetupRow(rows[0]) : null;
  },

  async createSetup(
    userId: string,
    input: Omit<TradingSetup, 'id' | 'userId' | 'performanceStats' | 'createdAt' | 'updatedAt'>
  ): Promise<TradingSetup> {
    const id = crypto.randomUUID();
    await executeStatement(
      `INSERT INTO trading_setups (
        id, user_id, name, description, direction, entry_conditions, confirmation_conditions,
        invalidations, stop_loss_methodology, target_methodology, preferred_market_conditions,
        avoid_conditions, associated_strategies_json, associated_rule_ids_json, reference_images_json, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        input.name,
        input.description,
        input.direction,
        input.entryConditions,
        input.confirmationConditions,
        input.invalidations,
        input.stopLossMethodology,
        input.targetMethodology,
        input.preferredMarketConditions,
        input.avoidConditions,
        JSON.stringify(input.associatedStrategies ?? []),
        JSON.stringify(input.associatedRuleIds ?? []),
        JSON.stringify(input.referenceImages ?? []),
        input.notes,
      ]
    );
    return (await this.findSetupByIdAndUser(id, userId))!;
  },

  async updateSetup(
    id: string,
    userId: string,
    input: Omit<TradingSetup, 'id' | 'userId' | 'performanceStats' | 'createdAt' | 'updatedAt'>
  ): Promise<TradingSetup | null> {
    const existing = await this.findSetupByIdAndUser(id, userId);
    if (!existing) return null;
    await executeStatement(
      `UPDATE trading_setups SET
        name = ?, description = ?, direction = ?, entry_conditions = ?, confirmation_conditions = ?,
        invalidations = ?, stop_loss_methodology = ?, target_methodology = ?, preferred_market_conditions = ?,
        avoid_conditions = ?, associated_strategies_json = ?, associated_rule_ids_json = ?,
        reference_images_json = ?, notes = ?
       WHERE id = ? AND user_id = ?`,
      [
        input.name,
        input.description,
        input.direction,
        input.entryConditions,
        input.confirmationConditions,
        input.invalidations,
        input.stopLossMethodology,
        input.targetMethodology,
        input.preferredMarketConditions,
        input.avoidConditions,
        JSON.stringify(input.associatedStrategies ?? []),
        JSON.stringify(input.associatedRuleIds ?? []),
        JSON.stringify(input.referenceImages ?? []),
        input.notes,
        id,
        userId,
      ]
    );
    return this.findSetupByIdAndUser(id, userId);
  },

  async deleteSetup(id: string, userId: string): Promise<boolean> {
    const existing = await this.findSetupByIdAndUser(id, userId);
    if (!existing) return false;
    await executeStatement(`DELETE FROM trading_setups WHERE id = ? AND user_id = ?`, [id, userId]);
    return true;
  },

  // --- LEARNING ITEMS ---
  async listLearningItems(userId: string): Promise<DnaLearningItem[]> {
    const rows = await queryRows<LearningRow[]>(
      `SELECT * FROM dna_learning_items WHERE user_id = ? ORDER BY updated_at DESC`,
      [userId]
    );
    return rows.map(mapLearningRow);
  },

  async findLearningByIdAndUser(id: string, userId: string): Promise<DnaLearningItem | null> {
    const rows = await queryRows<LearningRow[]>(
      `SELECT * FROM dna_learning_items WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    return rows[0] ? mapLearningRow(rows[0]) : null;
  },

  async createLearningItem(
    userId: string,
    input: {
      learningCategory: DnaLearningCategory;
      title: string;
      description: string;
      sourceType: 'USER' | 'SYSTEM_INFERRED' | 'AI_SUGGESTED';
      status: DnaLearningStatus;
      supportingTradeIds: string[];
      metrics: Record<string, unknown>;
      sampleSize: number;
      confidenceLabel?: string | null;
      userCorrected?: boolean;
    }
  ): Promise<DnaLearningItem> {
    const id = crypto.randomUUID();
    await executeStatement(
      `INSERT INTO dna_learning_items (
        id, user_id, learning_category, title, description, source_type, status,
        supporting_trade_ids_json, metrics_json, sample_size, confidence_label, user_corrected
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        input.learningCategory,
        input.title,
        input.description,
        input.sourceType,
        input.status,
        JSON.stringify(input.supportingTradeIds ?? []),
        JSON.stringify(input.metrics ?? {}),
        input.sampleSize,
        input.confidenceLabel ?? null,
        input.userCorrected ? 1 : 0,
      ]
    );
    return (await this.findLearningByIdAndUser(id, userId))!;
  },

  async updateLearningItem(
    id: string,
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
  ): Promise<DnaLearningItem | null> {
    const existing = await this.findLearningByIdAndUser(id, userId);
    if (!existing) return null;
    await executeStatement(
      `UPDATE dna_learning_items SET
        learning_category = ?, title = ?, description = ?, status = ?,
        supporting_trade_ids_json = ?, metrics_json = ?, sample_size = ?,
        confidence_label = ?, user_corrected = ?
       WHERE id = ? AND user_id = ?`,
      [
        input.learningCategory,
        input.title,
        input.description,
        input.status,
        JSON.stringify(input.supportingTradeIds ?? []),
        JSON.stringify(input.metrics ?? {}),
        input.sampleSize,
        input.confidenceLabel ?? null,
        input.userCorrected ? 1 : 0,
        id,
        userId,
      ]
    );
    return this.findLearningByIdAndUser(id, userId);
  },

  async deleteLearningItem(id: string, userId: string): Promise<boolean> {
    const existing = await this.findLearningByIdAndUser(id, userId);
    if (!existing) return false;
    await executeStatement(`DELETE FROM dna_learning_items WHERE id = ? AND user_id = ?`, [
      id,
      userId,
    ]);
    return true;
  },

  // --- SCREENSHOTS ---
  async addScreenshot(
    userId: string,
    input: {
      journalEntryId: string | null;
      paperPositionId: string | null;
      category: ScreenshotCategory;
      mimeType: string;
      imageDataUrl: string;
      caption: string | null;
    }
  ): Promise<TradeScreenshot> {
    const id = crypto.randomUUID();
    await executeStatement(
      `INSERT INTO trade_screenshots
        (id, user_id, journal_entry_id, paper_position_id, category, mime_type, image_data_url, caption)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        input.journalEntryId,
        input.paperPositionId,
        input.category,
        input.mimeType,
        input.imageDataUrl,
        input.caption,
      ]
    );
    const rows = await queryRows<ScreenshotRow[]>(
      `SELECT * FROM trade_screenshots WHERE id = ? LIMIT 1`,
      [id]
    );
    return mapScreenshotRow(rows[0]!);
  },

  async listScreenshots(userId: string): Promise<TradeScreenshot[]> {
    const rows = await queryRows<ScreenshotRow[]>(
      `SELECT * FROM trade_screenshots WHERE user_id = ? ORDER BY created_at DESC LIMIT 200`,
      [userId]
    );
    return rows.map(mapScreenshotRow);
  },

  async listScreenshotsByPosition(userId: string, positionId: string): Promise<TradeScreenshot[]> {
    const rows = await queryRows<ScreenshotRow[]>(
      `SELECT * FROM trade_screenshots WHERE user_id = ? AND paper_position_id = ? ORDER BY created_at ASC`,
      [userId, positionId]
    );
    return rows.map(mapScreenshotRow);
  },

  async listScreenshotsByJournal(userId: string, journalId: string): Promise<TradeScreenshot[]> {
    const rows = await queryRows<ScreenshotRow[]>(
      `SELECT * FROM trade_screenshots WHERE user_id = ? AND journal_entry_id = ? ORDER BY created_at ASC`,
      [userId, journalId]
    );
    return rows.map(mapScreenshotRow);
  },

  async deleteScreenshot(id: string, userId: string): Promise<boolean> {
    const rows = await queryRows<ScreenshotRow[]>(
      `SELECT id FROM trade_screenshots WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    if (!rows[0]) return false;
    await executeStatement(`DELETE FROM trade_screenshots WHERE id = ? AND user_id = ?`, [
      id,
      userId,
    ]);
    return true;
  },

  // --- AI FEEDBACK HISTORY & PATTERNS ---
  async saveFeedback(
    userId: string,
    input: {
      providerId: AIProviderId;
      modelId: string;
      analysisType: CoachAnalysisType;
      targetRefId: string | null;
      reviewPeriod: string | null;
      inputSnapshot: Record<string, unknown>;
      feedbackText: string;
      structuredRecommendations: Record<string, unknown>;
    }
  ): Promise<AIFeedbackRecord> {
    const id = crypto.randomUUID();
    await executeStatement(
      `INSERT INTO ai_feedback_history (
        id, user_id, provider_id, model_id, analysis_type, target_ref_id, review_period,
        input_snapshot_json, feedback_text, structured_recommendations_json,
        decision_status, linked_rule_ids_json, linked_learning_ids_json, version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', '[]', '[]', 1)`,
      [
        id,
        userId,
        input.providerId,
        input.modelId,
        input.analysisType,
        input.targetRefId,
        input.reviewPeriod,
        JSON.stringify(input.inputSnapshot ?? {}),
        input.feedbackText,
        JSON.stringify(input.structuredRecommendations ?? {}),
      ]
    );
    const rows = await queryRows<FeedbackRow[]>(
      `SELECT * FROM ai_feedback_history WHERE id = ? LIMIT 1`,
      [id]
    );
    return mapFeedbackRow(rows[0]!);
  },

  async listFeedback(userId: string, limit = 50): Promise<AIFeedbackRecord[]> {
    const safeLimit = Math.min(Math.max(1, Math.trunc(limit)), 100);
    const rows = await queryRows<FeedbackRow[]>(
      `SELECT * FROM ai_feedback_history WHERE user_id = ? ORDER BY created_at DESC LIMIT ${safeLimit}`,
      [userId]
    );
    return rows.map(mapFeedbackRow);
  },

  async listFeedbackByTarget(userId: string, targetRefId: string): Promise<AIFeedbackRecord[]> {
    const rows = await queryRows<FeedbackRow[]>(
      `SELECT * FROM ai_feedback_history WHERE user_id = ? AND target_ref_id = ? ORDER BY created_at DESC`,
      [userId, targetRefId]
    );
    return rows.map(mapFeedbackRow);
  },

  async updateFeedbackDecision(
    id: string,
    userId: string,
    input: {
      decisionStatus: FeedbackDecisionStatus;
      userResponse?: string | null;
      linkedRuleIds?: string[];
      linkedLearningIds?: string[];
    }
  ): Promise<AIFeedbackRecord | null> {
    const rows = await queryRows<FeedbackRow[]>(
      `SELECT * FROM ai_feedback_history WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    if (!rows[0]) return null;

    await executeStatement(
      `UPDATE ai_feedback_history SET
        decision_status = ?,
        user_response = ?,
        linked_rule_ids_json = ?,
        linked_learning_ids_json = ?,
        version = version + 1
       WHERE id = ? AND user_id = ?`,
      [
        input.decisionStatus,
        input.userResponse ?? rows[0].user_response,
        JSON.stringify(
          input.linkedRuleIds ?? parseJson<string[]>(rows[0].linked_rule_ids_json, [])
        ),
        JSON.stringify(
          input.linkedLearningIds ?? parseJson<string[]>(rows[0].linked_learning_ids_json, [])
        ),
        id,
        userId,
      ]
    );
    const updated = await queryRows<FeedbackRow[]>(
      `SELECT * FROM ai_feedback_history WHERE id = ? LIMIT 1`,
      [id]
    );
    return mapFeedbackRow(updated[0]!);
  },

  async saveDiscoveredPattern(
    userId: string,
    input: {
      feedbackId: string | null;
      title: string;
      description: string;
      supportingTradeIds: string[];
      sampleSize: number;
      metrics: Record<string, unknown>;
      confidenceNotes: string;
    }
  ): Promise<AIDiscoveredPattern> {
    const id = crypto.randomUUID();
    await executeStatement(
      `INSERT INTO ai_discovered_patterns (
        id, user_id, feedback_id, title, description, supporting_trade_ids_json,
        sample_size, metrics_json, confidence_notes, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'UNVERIFIED')`,
      [
        id,
        userId,
        input.feedbackId,
        input.title,
        input.description,
        JSON.stringify(input.supportingTradeIds ?? []),
        input.sampleSize,
        JSON.stringify(input.metrics ?? {}),
        input.confidenceNotes,
      ]
    );
    const rows = await queryRows<PatternRow[]>(
      `SELECT * FROM ai_discovered_patterns WHERE id = ? LIMIT 1`,
      [id]
    );
    return mapPatternRow(rows[0]!);
  },

  async listDiscoveredPatterns(userId: string): Promise<AIDiscoveredPattern[]> {
    const rows = await queryRows<PatternRow[]>(
      `SELECT * FROM ai_discovered_patterns WHERE user_id = ? ORDER BY discovered_at DESC`,
      [userId]
    );
    return rows.map(mapPatternRow);
  },

  async updatePatternStatus(
    id: string,
    userId: string,
    status: PatternStatus,
    userNotes: string | null
  ): Promise<AIDiscoveredPattern | null> {
    const rows = await queryRows<PatternRow[]>(
      `SELECT * FROM ai_discovered_patterns WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    if (!rows[0]) return null;
    await executeStatement(
      `UPDATE ai_discovered_patterns SET status = ?, user_notes = ? WHERE id = ? AND user_id = ?`,
      [status, userNotes, id, userId]
    );
    const updated = await queryRows<PatternRow[]>(
      `SELECT * FROM ai_discovered_patterns WHERE id = ? LIMIT 1`,
      [id]
    );
    return mapPatternRow(updated[0]!);
  },
};

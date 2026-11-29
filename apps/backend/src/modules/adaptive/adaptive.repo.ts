import crypto from 'crypto';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { executeStatement, queryRows } from '../../db/pool';
import type {
  AdaptiveRecommendation,
  AdaptiveRiskMode,
  AdaptiveRiskSettings,
  AdaptiveScalingRules,
  RecommendationOutcomesSummary,
  RecommendationSnapshotRecord,
  TradeDecision,
} from '@ptrm/shared';

interface SettingsRow extends RowDataPacket {
  id: string;
  user_id: string;
  risk_mode: AdaptiveRiskMode;
  min_reliable_sample_size: number;
  min_required_rr_default: number;
  custom_risk_multiplier: number;
  reduce_size_drawdown_pct: number;
  scaling_rules_json: string | AdaptiveScalingRules;
  updated_at: Date | string;
}

interface SnapshotRow extends RowDataPacket {
  id: string;
  user_id: string;
  trading_plan_id: string | null;
  paper_order_id: string | null;
  algorithm_version: string;
  risk_mode: AdaptiveRiskMode;
  decision: TradeDecision;
  inputs_json: string | Record<string, unknown>;
  outputs_json: string | AdaptiveRecommendation;
  reasons_json: string | string[];
  user_accepted_suggestion: number | null;
  linked_order_status: string | null;
  linked_position_pnl: number | null;
  created_at: Date | string;
}

export const DEFAULT_SCALING_RULES: AdaptiveScalingRules = {
  conservativeMultiplier: 0.5,
  balancedMultiplier: 0.85,
  aggressiveMaxMultiplier: 1.0,
  streakPenaltyPerLossPct: 15,
  lowSampleCapMultiplier: 0.65,
  negativeExpectancyCapMultiplier: 0.5,
};

function parseJson<T>(val: string | T): T {
  return typeof val === 'string' ? (JSON.parse(val) as T) : val;
}

function mapSettingsRow(row: SettingsRow): AdaptiveRiskSettings {
  return {
    id: row.id,
    userId: row.user_id,
    riskMode: row.risk_mode,
    minReliableSampleSize: Number(row.min_reliable_sample_size),
    minRequiredRrDefault: Number(row.min_required_rr_default),
    customRiskMultiplier: Number(row.custom_risk_multiplier),
    reduceSizeDrawdownPct: Number(row.reduce_size_drawdown_pct),
    scalingRules: parseJson<AdaptiveScalingRules>(row.scaling_rules_json),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapSnapshotRow(row: SnapshotRow): RecommendationSnapshotRecord {
  return {
    id: row.id,
    userId: row.user_id,
    tradingPlanId: row.trading_plan_id,
    paperOrderId: row.paper_order_id,
    algorithmVersion: row.algorithm_version,
    riskMode: row.risk_mode,
    decision: row.decision,
    inputs: parseJson<Record<string, unknown>>(row.inputs_json),
    outputs: parseJson<AdaptiveRecommendation>(row.outputs_json),
    reasons: parseJson<string[]>(row.reasons_json),
    userAcceptedSuggestion:
      row.user_accepted_suggestion !== null ? Boolean(row.user_accepted_suggestion) : null,
    linkedOrderStatus: row.linked_order_status,
    linkedPositionPnl:
      row.linked_position_pnl !== null ? Number(row.linked_position_pnl) : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export const adaptiveRepo = {
  async getOrCreateSettings(userId: string): Promise<AdaptiveRiskSettings> {
    const rows = await queryRows<SettingsRow[]>(
      `SELECT * FROM adaptive_risk_settings WHERE user_id = ? LIMIT 1`,
      [userId]
    );
    if (rows[0]) return mapSettingsRow(rows[0]);

    const id = crypto.randomUUID();
    await executeStatement(
      `INSERT IGNORE INTO adaptive_risk_settings
        (id, user_id, risk_mode, min_reliable_sample_size, min_required_rr_default, custom_risk_multiplier, reduce_size_drawdown_pct, scaling_rules_json)
       VALUES (?, ?, 'BALANCED', 20, 1.50, 1.000, 50.00, ?)`,
      [id, userId, JSON.stringify(DEFAULT_SCALING_RULES)]
    );
    const created = await queryRows<SettingsRow[]>(
      `SELECT * FROM adaptive_risk_settings WHERE user_id = ? LIMIT 1`,
      [userId]
    );
    return mapSettingsRow(created[0]!);
  },

  async upsertSettings(
    userId: string,
    input: Omit<AdaptiveRiskSettings, 'id' | 'userId' | 'updatedAt'>
  ): Promise<AdaptiveRiskSettings> {
    await this.getOrCreateSettings(userId);
    await executeStatement(
      `UPDATE adaptive_risk_settings SET
        risk_mode = ?,
        min_reliable_sample_size = ?,
        min_required_rr_default = ?,
        custom_risk_multiplier = ?,
        reduce_size_drawdown_pct = ?,
        scaling_rules_json = ?
       WHERE user_id = ?`,
      [
        input.riskMode,
        input.minReliableSampleSize,
        input.minRequiredRrDefault,
        input.customRiskMultiplier,
        input.reduceSizeDrawdownPct,
        JSON.stringify(input.scalingRules),
        userId,
      ]
    );
    return this.getOrCreateSettings(userId);
  },

  async saveSnapshot(
    userId: string,
    tradingPlanId: string | null,
    inputs: Record<string, unknown>,
    recommendation: AdaptiveRecommendation
  ): Promise<void> {
    await executeStatement(
      `INSERT INTO adaptive_recommendations
        (id, user_id, trading_plan_id, paper_order_id, algorithm_version, risk_mode, decision, inputs_json, outputs_json, reasons_json)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
      [
        recommendation.recommendationId,
        userId,
        tradingPlanId,
        recommendation.algorithmVersion,
        recommendation.riskMode,
        recommendation.decision,
        JSON.stringify(inputs),
        JSON.stringify(recommendation),
        JSON.stringify(recommendation.reasons),
      ]
    );
  },

  async findSnapshotByIdAndUser(
    id: string,
    userId: string
  ): Promise<RecommendationSnapshotRecord | null> {
    const rows = await queryRows<SnapshotRow[]>(
      `SELECT r.*, NULL AS linked_order_status, NULL AS linked_position_pnl
       FROM adaptive_recommendations r
       WHERE r.id = ? AND r.user_id = ? LIMIT 1`,
      [id, userId]
    );
    return rows[0] ? mapSnapshotRow(rows[0]) : null;
  },

  async linkToOrderWithConn(
    conn: PoolConnection,
    recommendationId: string,
    userId: string,
    orderId: string,
    acceptedSuggestion: boolean
  ): Promise<void> {
    await conn.execute(
      `UPDATE adaptive_recommendations
       SET paper_order_id = ?, user_accepted_suggestion = ?
       WHERE id = ? AND user_id = ?`,
      [orderId, acceptedSuggestion ? 1 : 0, recommendationId, userId]
    );
  },

  async getOutcomesSummary(userId: string): Promise<RecommendationOutcomesSummary> {
    const rows = await queryRows<SnapshotRow[]>(
      `SELECT
        r.*,
        o.status AS linked_order_status,
        (
          SELECT p.realized_pnl
          FROM paper_positions p
          WHERE p.user_id = r.user_id
            AND p.symbol = o.symbol
            AND p.is_open = 0
            AND p.opened_at >= DATE_SUB(o.created_at, INTERVAL 2 SECOND)
          ORDER BY p.opened_at ASC
          LIMIT 1
        ) AS linked_position_pnl
       FROM adaptive_recommendations r
       LEFT JOIN paper_orders o ON o.id = r.paper_order_id AND o.user_id = r.user_id
       WHERE r.user_id = ?
       ORDER BY r.created_at DESC
       LIMIT 50`,
      [userId]
    );

    const snapshots = rows.map(mapSnapshotRow);
    const byDecision: Record<TradeDecision, number> = {
      ACCEPT: 0,
      REDUCE_POSITION_SIZE: 0,
      WAIT_MODIFY_SETUP: 0,
      REJECT: 0,
    };

    let linkedOrdersCount = 0;
    let acceptedSuggestionCount = 0;
    let overriddenSuggestionCount = 0;
    let realizedPnlWhenFollowed = 0;
    let realizedPnlWhenOverridden = 0;

    for (const s of snapshots) {
      byDecision[s.decision] = (byDecision[s.decision] ?? 0) + 1;
      if (s.paperOrderId) {
        linkedOrdersCount += 1;
        if (s.userAcceptedSuggestion === true) {
          acceptedSuggestionCount += 1;
          if (s.linkedPositionPnl !== null) realizedPnlWhenFollowed += s.linkedPositionPnl;
        } else if (s.userAcceptedSuggestion === false) {
          overriddenSuggestionCount += 1;
          if (s.linkedPositionPnl !== null) realizedPnlWhenOverridden += s.linkedPositionPnl;
        }
      }
    }

    return {
      totalRecommendations: snapshots.length,
      byDecision,
      linkedOrdersCount,
      acceptedSuggestionCount,
      overriddenSuggestionCount,
      realizedPnlWhenFollowed: Number(realizedPnlWhenFollowed.toFixed(2)),
      realizedPnlWhenOverridden: Number(realizedPnlWhenOverridden.toFixed(2)),
      recentSnapshots: snapshots,
    };
  },
};

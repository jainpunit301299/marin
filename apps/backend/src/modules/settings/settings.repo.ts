import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { executeStatement, queryRows } from '../../db/pool';
import type { TradingMode, TradingRiskProfile } from '@ptrm/shared';

interface RiskProfileRow extends RowDataPacket {
  id: string;
  user_id: string;
  profile_name: string;
  trading_mode: TradingMode;
  base_currency: string;
  capital_allocated: number | null;
  max_daily_loss_pct: number | null;
  max_daily_loss_abs: number | null;
  max_risk_per_trade_pct: number | null;
  max_open_positions: number | null;
  max_trades_per_day: number | null;
  profit_lock_enabled: number;
  profit_lock_trigger_pct: number | null;
  trailing_drawdown_pct: number | null;
  custom_rules_json: string | Record<string, unknown>;
  is_active: number;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapProfileRow(row: RiskProfileRow): TradingRiskProfile {
  const customRules =
    typeof row.custom_rules_json === 'string'
      ? (JSON.parse(row.custom_rules_json) as Record<string, unknown>)
      : row.custom_rules_json ?? {};

  return {
    id: row.id,
    userId: row.user_id,
    profileName: row.profile_name,
    tradingMode: row.trading_mode,
    baseCurrency: row.base_currency,
    capitalAllocated: row.capital_allocated !== null ? Number(row.capital_allocated) : null,
    maxDailyLossPct: row.max_daily_loss_pct !== null ? Number(row.max_daily_loss_pct) : null,
    maxDailyLossAbs: row.max_daily_loss_abs !== null ? Number(row.max_daily_loss_abs) : null,
    maxRiskPerTradePct:
      row.max_risk_per_trade_pct !== null ? Number(row.max_risk_per_trade_pct) : null,
    maxOpenPositions: row.max_open_positions !== null ? Number(row.max_open_positions) : null,
    maxTradesPerDay: row.max_trades_per_day !== null ? Number(row.max_trades_per_day) : null,
    profitLockEnabled: Boolean(row.profit_lock_enabled),
    profitLockTriggerPct:
      row.profit_lock_trigger_pct !== null ? Number(row.profit_lock_trigger_pct) : null,
    trailingDrawdownPct:
      row.trailing_drawdown_pct !== null ? Number(row.trailing_drawdown_pct) : null,
    customRules,
    isActive: Boolean(row.is_active),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export const settingsRepo = {
  async listProfilesByUser(userId: string): Promise<TradingRiskProfile[]> {
    const rows = await queryRows<RiskProfileRow[]>(
      `SELECT * FROM trading_risk_profiles WHERE user_id = ? ORDER BY is_active DESC, updated_at DESC`,
      [userId]
    );
    return rows.map(mapProfileRow);
  },

  async findByIdAndUser(id: string, userId: string): Promise<TradingRiskProfile | null> {
    const rows = await queryRows<RiskProfileRow[]>(
      `SELECT * FROM trading_risk_profiles WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    return rows[0] ? mapProfileRow(rows[0]) : null;
  },

  async findActiveByUser(userId: string): Promise<TradingRiskProfile | null> {
    const rows = await queryRows<RiskProfileRow[]>(
      `SELECT * FROM trading_risk_profiles WHERE user_id = ? AND is_active = 1 ORDER BY updated_at DESC LIMIT 1`,
      [userId]
    );
    return rows[0] ? mapProfileRow(rows[0]) : null;
  },

  async createProfile(
    userId: string,
    input: Omit<TradingRiskProfile, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ): Promise<TradingRiskProfile> {
    const id = crypto.randomUUID();
    if (input.isActive) {
      await executeStatement(`UPDATE trading_risk_profiles SET is_active = 0 WHERE user_id = ?`, [
        userId,
      ]);
    }
    await executeStatement(
      `INSERT INTO trading_risk_profiles (
        id, user_id, profile_name, trading_mode, base_currency,
        capital_allocated, max_daily_loss_pct, max_daily_loss_abs,
        max_risk_per_trade_pct, max_open_positions, max_trades_per_day,
        profit_lock_enabled, profit_lock_trigger_pct, trailing_drawdown_pct,
        custom_rules_json, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        input.profileName,
        input.tradingMode,
        input.baseCurrency,
        input.capitalAllocated ?? null,
        input.maxDailyLossPct ?? null,
        input.maxDailyLossAbs ?? null,
        input.maxRiskPerTradePct ?? null,
        input.maxOpenPositions ?? null,
        input.maxTradesPerDay ?? null,
        input.profitLockEnabled ? 1 : 0,
        input.profitLockTriggerPct ?? null,
        input.trailingDrawdownPct ?? null,
        JSON.stringify(input.customRules ?? {}),
        input.isActive ? 1 : 0,
      ]
    );
    const created = await this.findByIdAndUser(id, userId);
    if (!created) throw new Error('Failed to load created risk profile');
    return created;
  },

  async updateProfile(
    id: string,
    userId: string,
    input: Omit<TradingRiskProfile, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ): Promise<TradingRiskProfile | null> {
    const existing = await this.findByIdAndUser(id, userId);
    if (!existing) return null;

    if (input.isActive) {
      await executeStatement(
        `UPDATE trading_risk_profiles SET is_active = 0 WHERE user_id = ? AND id <> ?`,
        [userId, id]
      );
    }

    await executeStatement(
      `UPDATE trading_risk_profiles SET
        profile_name = ?,
        trading_mode = ?,
        base_currency = ?,
        capital_allocated = ?,
        max_daily_loss_pct = ?,
        max_daily_loss_abs = ?,
        max_risk_per_trade_pct = ?,
        max_open_positions = ?,
        max_trades_per_day = ?,
        profit_lock_enabled = ?,
        profit_lock_trigger_pct = ?,
        trailing_drawdown_pct = ?,
        custom_rules_json = ?,
        is_active = ?
      WHERE id = ? AND user_id = ?`,
      [
        input.profileName,
        input.tradingMode,
        input.baseCurrency,
        input.capitalAllocated ?? null,
        input.maxDailyLossPct ?? null,
        input.maxDailyLossAbs ?? null,
        input.maxRiskPerTradePct ?? null,
        input.maxOpenPositions ?? null,
        input.maxTradesPerDay ?? null,
        input.profitLockEnabled ? 1 : 0,
        input.profitLockTriggerPct ?? null,
        input.trailingDrawdownPct ?? null,
        JSON.stringify(input.customRules ?? {}),
        input.isActive ? 1 : 0,
        id,
        userId,
      ]
    );
    return this.findByIdAndUser(id, userId);
  },
};

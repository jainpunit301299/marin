import crypto from 'crypto';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { executeStatement, queryRows } from '../../db/pool';
import type {
  MarketBias,
  PlanStatus,
  PlanType,
  TradingPlan,
  TradingPlanConfig,
} from '@ptrm/shared';

interface PlanRow extends RowDataPacket {
  id: string;
  user_id: string;
  risk_profile_id: string | null;
  plan_date: Date | string;
  title: string;
  plan_type: PlanType;
  market_bias: MarketBias;
  instruments_json: string | string[];
  rules_json: string | string[];
  config_json: string | TradingPlanConfig | null;
  notes: string | null;
  status: PlanStatus;
  is_active: number;
  version: number;
  created_at: Date | string;
  updated_at: Date | string;
}

function parseJson<T>(val: string | T | null, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  return typeof val === 'string' ? (JSON.parse(val) as T) : val;
}

function formatDateOnly(val: Date | string): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function mapPlanRow(row: PlanRow): TradingPlan {
  return {
    id: row.id,
    userId: row.user_id,
    riskProfileId: row.risk_profile_id,
    planDate: formatDateOnly(row.plan_date),
    title: row.title,
    planType: row.plan_type ?? 'DAILY',
    marketBias: row.market_bias,
    instruments: parseJson<string[]>(row.instruments_json, []),
    rules: parseJson<string[]>(row.rules_json, []),
    status: row.status,
    isActive: Boolean(row.is_active),
    version: Number(row.version ?? 1),
    config: parseJson<TradingPlanConfig | null>(row.config_json, null),
    notes: row.notes ?? '',
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export type PlanWriteInput = Omit<TradingPlan, 'id' | 'userId' | 'version' | 'createdAt' | 'updatedAt'>;

export const plansRepo = {
  async listByUser(userId: string): Promise<TradingPlan[]> {
    const rows = await queryRows<PlanRow[]>(
      `SELECT * FROM trading_plans WHERE user_id = ? ORDER BY is_active DESC, plan_date DESC, updated_at DESC`,
      [userId]
    );
    return rows.map(mapPlanRow);
  },

  async findByIdAndUser(id: string, userId: string): Promise<TradingPlan | null> {
    const rows = await queryRows<PlanRow[]>(
      `SELECT * FROM trading_plans WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    return rows[0] ? mapPlanRow(rows[0]) : null;
  },

  async findActiveByUser(userId: string): Promise<TradingPlan | null> {
    const rows = await queryRows<PlanRow[]>(
      `SELECT * FROM trading_plans WHERE user_id = ? AND is_active = 1 ORDER BY updated_at DESC LIMIT 1`,
      [userId]
    );
    return rows[0] ? mapPlanRow(rows[0]) : null;
  },

  async create(userId: string, input: PlanWriteInput): Promise<TradingPlan> {
    const id = crypto.randomUUID();
    if (input.isActive) {
      await executeStatement(`UPDATE trading_plans SET is_active = 0 WHERE user_id = ?`, [userId]);
    }
    await executeStatement(
      `INSERT INTO trading_plans
        (id, user_id, risk_profile_id, plan_date, title, plan_type, market_bias, instruments_json, rules_json, config_json, notes, status, is_active, version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        id,
        userId,
        input.riskProfileId ?? null,
        input.planDate,
        input.title,
        input.planType,
        input.marketBias,
        JSON.stringify(input.instruments ?? []),
        JSON.stringify(input.rules ?? []),
        input.config ? JSON.stringify(input.config) : null,
        input.notes ?? '',
        input.isActive ? 'ACTIVE' : input.status,
        input.isActive ? 1 : 0,
      ]
    );
    const created = await this.findByIdAndUser(id, userId);
    if (!created) throw new Error('Failed to load created trading plan');
    return created;
  },

  async update(id: string, userId: string, input: PlanWriteInput): Promise<TradingPlan | null> {
    const existing = await this.findByIdAndUser(id, userId);
    if (!existing) return null;

    if (input.isActive && !existing.isActive) {
      await executeStatement(
        `UPDATE trading_plans SET is_active = 0 WHERE user_id = ? AND id <> ?`,
        [userId, id]
      );
    }

    await executeStatement(
      `UPDATE trading_plans SET
        risk_profile_id = ?,
        plan_date = ?,
        title = ?,
        plan_type = ?,
        market_bias = ?,
        instruments_json = ?,
        rules_json = ?,
        config_json = ?,
        notes = ?,
        status = ?,
        is_active = ?,
        version = version + 1
       WHERE id = ? AND user_id = ?`,
      [
        input.riskProfileId ?? null,
        input.planDate,
        input.title,
        input.planType,
        input.marketBias,
        JSON.stringify(input.instruments ?? []),
        JSON.stringify(input.rules ?? []),
        input.config ? JSON.stringify(input.config) : null,
        input.notes ?? '',
        input.isActive ? 'ACTIVE' : input.status,
        input.isActive ? 1 : 0,
        id,
        userId,
      ]
    );
    return this.findByIdAndUser(id, userId);
  },

  async setActiveWithConn(conn: PoolConnection, id: string, userId: string): Promise<void> {
    await conn.execute(`UPDATE trading_plans SET is_active = 0 WHERE user_id = ?`, [userId]);
    await conn.execute(
      `UPDATE trading_plans SET is_active = 1, status = 'ACTIVE' WHERE id = ? AND user_id = ?`,
      [id, userId]
    );
  },

  async remove(id: string, userId: string): Promise<boolean> {
    const existing = await this.findByIdAndUser(id, userId);
    if (!existing) return false;
    await executeStatement(`DELETE FROM trading_plans WHERE id = ? AND user_id = ?`, [id, userId]);
    return true;
  },
};

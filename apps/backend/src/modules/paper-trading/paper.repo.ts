import crypto from 'crypto';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { executeStatement, queryRows } from '../../db/pool';
import type {
  DailyRiskSnapshot,
  ExchangeSegment,
  OptionType,
  OrderSide,
  OrderStatus,
  OrderType,
  PaperOrder,
  PaperPosition,
  SpreadLegInput,
  StrategyType,
  TradeClassification,
} from '@ptrm/shared';

interface OrderRow extends RowDataPacket {
  id: string;
  user_id: string;
  risk_profile_id: string | null;
  trading_plan_id: string | null;
  adaptive_recommendation_id: string | null;
  trading_mode: 'PAPER';
  trade_classification: TradeClassification;
  strategy_type: StrategyType;
  exchange: ExchangeSegment;
  symbol: string;
  instrument_type: OptionType;
  strike_price: number | null;
  expiry_date: Date | string | null;
  side: OrderSide;
  order_type: OrderType;
  quantity: number;
  lot_size: number;
  limit_price: number | null;
  stop_loss_price: number | null;
  filled_price: number | null;
  estimated_risk_amount: number;
  estimated_costs_amount: number;
  spread_legs_json: string | SpreadLegInput[] | null;
  status: OrderStatus;
  rejection_reason: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface PositionRow extends RowDataPacket {
  id: string;
  user_id: string;
  risk_profile_id: string | null;
  trading_plan_id: string | null;
  trade_classification: TradeClassification;
  strategy_type: StrategyType;
  exchange: ExchangeSegment;
  symbol: string;
  instrument_type: OptionType;
  strike_price: number | null;
  expiry_date: Date | string | null;
  side: OrderSide;
  quantity: number;
  lot_size: number;
  average_price: number;
  last_price: number;
  stop_loss_price: number | null;
  target_price: number | null;
  estimated_risk_amount: number;
  estimated_costs_amount: number;
  spread_legs_json: string | SpreadLegInput[] | null;
  realized_pnl: number;
  is_open: number;
  opened_at: Date | string;
  closed_at: Date | string | null;
}

interface DailySnapshotRow extends RowDataPacket {
  id: string;
  user_id: string;
  trade_date: Date | string;
  realized_pnl: number;
  peak_realized_pnl: number;
  trades_count: number;
  counter_trades_count: number;
  consecutive_losses: number;
  last_loss_at: Date | string | null;
  cooldown_until: Date | string | null;
  primary_risk_consumed: number;
  counter_risk_consumed: number;
  experimental_risk_consumed: number;
  stepwise_locked_floor: number | null;
  profit_lock_triggered: number;
  daily_loss_locked: number;
  locked_reason: string | null;
  updated_at: Date | string;
}

function parseJson<T>(val: string | T | null): T | null {
  if (val === null || val === undefined) return null;
  return typeof val === 'string' ? (JSON.parse(val) as T) : val;
}

function formatDateOnly(val: Date | string | null): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function computeUnrealizedPnl(side: OrderSide, qty: number, avg: number, ltp: number): number {
  const diff = side === 'BUY' ? ltp - avg : avg - ltp;
  return Number((diff * qty).toFixed(4));
}

function mapOrderRow(row: OrderRow): PaperOrder {
  return {
    id: row.id,
    userId: row.user_id,
    riskProfileId: row.risk_profile_id,
    tradingPlanId: row.trading_plan_id,
    adaptiveRecommendationId: row.adaptive_recommendation_id ?? null,
    tradingMode: row.trading_mode,
    tradeClassification: row.trade_classification ?? 'PRIMARY_SETUP',
    strategyType: row.strategy_type ?? 'OPTIONS_BUYING',
    exchange: row.exchange,
    symbol: row.symbol,
    instrumentType: row.instrument_type,
    strikePrice: row.strike_price !== null ? Number(row.strike_price) : null,
    expiryDate: formatDateOnly(row.expiry_date),
    side: row.side,
    orderType: row.order_type,
    quantity: Number(row.quantity),
    lotSize: Number(row.lot_size),
    limitPrice: row.limit_price !== null ? Number(row.limit_price) : null,
    stopLossPrice: row.stop_loss_price !== null ? Number(row.stop_loss_price) : null,
    filledPrice: row.filled_price !== null ? Number(row.filled_price) : null,
    estimatedRiskAmount: Number(row.estimated_risk_amount ?? 0),
    estimatedCostsAmount: Number(row.estimated_costs_amount ?? 0),
    spreadLegs: parseJson<SpreadLegInput[]>(row.spread_legs_json),
    status: row.status,
    rejectionReason: row.rejection_reason,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapPositionRow(row: PositionRow): PaperPosition {
  const avg = Number(row.average_price);
  const last = Number(row.last_price || row.average_price);
  const qty = Number(row.quantity);
  const isOpen = Boolean(row.is_open);

  return {
    id: row.id,
    userId: row.user_id,
    riskProfileId: row.risk_profile_id,
    tradingPlanId: row.trading_plan_id,
    tradeClassification: row.trade_classification ?? 'PRIMARY_SETUP',
    strategyType: row.strategy_type ?? 'OPTIONS_BUYING',
    exchange: row.exchange,
    symbol: row.symbol,
    instrumentType: row.instrument_type,
    strikePrice: row.strike_price !== null ? Number(row.strike_price) : null,
    expiryDate: formatDateOnly(row.expiry_date),
    side: row.side,
    quantity: qty,
    lotSize: Number(row.lot_size),
    averagePrice: avg,
    lastPrice: last,
    stopLossPrice: row.stop_loss_price !== null ? Number(row.stop_loss_price) : null,
    targetPrice: row.target_price !== null ? Number(row.target_price) : null,
    estimatedRiskAmount: Number(row.estimated_risk_amount ?? 0),
    estimatedCostsAmount: Number(row.estimated_costs_amount ?? 0),
    spreadLegs: parseJson<SpreadLegInput[]>(row.spread_legs_json),
    unrealizedPnl: isOpen ? computeUnrealizedPnl(row.side, qty, avg, last) : 0,
    realizedPnl: Number(row.realized_pnl),
    isOpen,
    openedAt: new Date(row.opened_at).toISOString(),
    closedAt: row.closed_at ? new Date(row.closed_at).toISOString() : null,
  };
}

function mapSnapshotRow(row: DailySnapshotRow): DailyRiskSnapshot {
  return {
    tradeDate: formatDateOnly(row.trade_date) ?? '',
    realizedPnl: Number(row.realized_pnl),
    peakRealizedPnl: Number(row.peak_realized_pnl),
    tradesCount: Number(row.trades_count),
    counterTradesCount: Number(row.counter_trades_count ?? 0),
    consecutiveLosses: Number(row.consecutive_losses ?? 0),
    lastLossAt: row.last_loss_at ? new Date(row.last_loss_at).toISOString() : null,
    cooldownUntil: row.cooldown_until ? new Date(row.cooldown_until).toISOString() : null,
    primaryRiskConsumed: Number(row.primary_risk_consumed ?? 0),
    counterRiskConsumed: Number(row.counter_risk_consumed ?? 0),
    experimentalRiskConsumed: Number(row.experimental_risk_consumed ?? 0),
    stepwiseLockedFloor:
      row.stepwise_locked_floor !== null && row.stepwise_locked_floor !== undefined
        ? Number(row.stepwise_locked_floor)
        : null,
    profitLockTriggered: Boolean(row.profit_lock_triggered),
    dailyLossLocked: Boolean(row.daily_loss_locked),
    lockedReason: row.locked_reason,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export type SnapshotUpdatePayload = {
  realizedPnl: number;
  peakRealizedPnl: number;
  tradesCount: number;
  counterTradesCount: number;
  consecutiveLosses: number;
  lastLossAt: string | null;
  cooldownUntil: string | null;
  primaryRiskConsumed: number;
  counterRiskConsumed: number;
  experimentalRiskConsumed: number;
  stepwiseLockedFloor: number | null;
  profitLockTriggered: boolean;
  dailyLossLocked: boolean;
  lockedReason: string | null;
};

export const paperRepo = {
  async getOrCreateDailySnapshot(userId: string, tradeDate: string): Promise<DailyRiskSnapshot> {
    const existing = await queryRows<DailySnapshotRow[]>(
      `SELECT * FROM daily_risk_snapshots WHERE user_id = ? AND trade_date = ? LIMIT 1`,
      [userId, tradeDate]
    );
    if (existing[0]) {
      return mapSnapshotRow(existing[0]);
    }
    const id = crypto.randomUUID();
    await executeStatement(
      `INSERT IGNORE INTO daily_risk_snapshots (id, user_id, trade_date) VALUES (?, ?, ?)`,
      [id, userId, tradeDate]
    );
    const created = await queryRows<DailySnapshotRow[]>(
      `SELECT * FROM daily_risk_snapshots WHERE user_id = ? AND trade_date = ? LIMIT 1`,
      [userId, tradeDate]
    );
    return mapSnapshotRow(created[0]!);
  },

  async getOrCreateDailySnapshotForUpdate(
    conn: PoolConnection,
    userId: string,
    tradeDate: string
  ): Promise<DailyRiskSnapshot> {
    const [existing] = await conn.execute<DailySnapshotRow[]>(
      `SELECT * FROM daily_risk_snapshots WHERE user_id = ? AND trade_date = ? LIMIT 1 FOR UPDATE`,
      [userId, tradeDate]
    );
    if (existing[0]) {
      return mapSnapshotRow(existing[0]);
    }
    const id = crypto.randomUUID();
    await conn.execute(
      `INSERT IGNORE INTO daily_risk_snapshots (id, user_id, trade_date) VALUES (?, ?, ?)`,
      [id, userId, tradeDate]
    );
    const [locked] = await conn.execute<DailySnapshotRow[]>(
      `SELECT * FROM daily_risk_snapshots WHERE user_id = ? AND trade_date = ? LIMIT 1 FOR UPDATE`,
      [userId, tradeDate]
    );
    return mapSnapshotRow(locked[0]!);
  },

  async updateDailySnapshotWithConn(
    conn: PoolConnection,
    userId: string,
    tradeDate: string,
    data: SnapshotUpdatePayload
  ): Promise<DailyRiskSnapshot> {
    await conn.execute(
      `UPDATE daily_risk_snapshots SET
        realized_pnl = ?,
        peak_realized_pnl = ?,
        trades_count = ?,
        counter_trades_count = ?,
        consecutive_losses = ?,
        last_loss_at = ?,
        cooldown_until = ?,
        primary_risk_consumed = ?,
        counter_risk_consumed = ?,
        experimental_risk_consumed = ?,
        stepwise_locked_floor = ?,
        profit_lock_triggered = ?,
        daily_loss_locked = ?,
        locked_reason = ?
       WHERE user_id = ? AND trade_date = ?`,
      [
        data.realizedPnl,
        data.peakRealizedPnl,
        data.tradesCount,
        data.counterTradesCount,
        data.consecutiveLosses,
        data.lastLossAt ? new Date(data.lastLossAt) : null,
        data.cooldownUntil ? new Date(data.cooldownUntil) : null,
        data.primaryRiskConsumed,
        data.counterRiskConsumed,
        data.experimentalRiskConsumed,
        data.stepwiseLockedFloor,
        data.profitLockTriggered ? 1 : 0,
        data.dailyLossLocked ? 1 : 0,
        data.lockedReason,
        userId,
        tradeDate,
      ]
    );
    const [rows] = await conn.execute<DailySnapshotRow[]>(
      `SELECT * FROM daily_risk_snapshots WHERE user_id = ? AND trade_date = ? LIMIT 1`,
      [userId, tradeDate]
    );
    return mapSnapshotRow(rows[0]!);
  },

  async getPeriodRealizedPnl(userId: string, fromDate: string, toDate?: string): Promise<number> {
    const sql = toDate
      ? `SELECT COALESCE(SUM(realized_pnl), 0) AS total FROM daily_risk_snapshots WHERE user_id = ? AND trade_date >= ? AND trade_date <= ?`
      : `SELECT COALESCE(SUM(realized_pnl), 0) AS total FROM daily_risk_snapshots WHERE user_id = ? AND trade_date >= ?`;
    const params = toDate ? [userId, fromDate, toDate] : [userId, fromDate];
    const rows = await queryRows<(RowDataPacket & { total: number | null })[]>(sql, params);
    return Number(rows[0]?.total ?? 0);
  },

  async getPeriodRealizedPnlWithConn(
    conn: PoolConnection,
    userId: string,
    fromDate: string,
    toDate: string
  ): Promise<number> {
    const [rows] = await conn.execute<(RowDataPacket & { total: number | null })[]>(
      `SELECT COALESCE(SUM(realized_pnl), 0) AS total FROM daily_risk_snapshots WHERE user_id = ? AND trade_date >= ? AND trade_date <= ?`,
      [userId, fromDate, toDate]
    );
    return Number(rows[0]?.total ?? 0);
  },

  async getCumulativeRealizedPnl(userId: string): Promise<number> {
    const rows = await queryRows<(RowDataPacket & { total: number | null })[]>(
      `SELECT COALESCE(SUM(realized_pnl), 0) AS total FROM daily_risk_snapshots WHERE user_id = ?`,
      [userId]
    );
    return Number(rows[0]?.total ?? 0);
  },

  async getCumulativeRealizedPnlWithConn(conn: PoolConnection, userId: string): Promise<number> {
    const [rows] = await conn.execute<(RowDataPacket & { total: number | null })[]>(
      `SELECT COALESCE(SUM(realized_pnl), 0) AS total FROM daily_risk_snapshots WHERE user_id = ?`,
      [userId]
    );
    return Number(rows[0]?.total ?? 0);
  },

  async listOrders(userId: string, limit = 100): Promise<PaperOrder[]> {
    const safeLimit = Math.min(Math.max(1, Math.trunc(limit)), 200);
    const rows = await queryRows<OrderRow[]>(
      `SELECT * FROM paper_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ${safeLimit}`,
      [userId]
    );
    return rows.map(mapOrderRow);
  },

  async createOrder(
    input: {
      userId: string;
      riskProfileId: string | null;
      tradingPlanId: string | null;
      adaptiveRecommendationId?: string | null;
      tradeClassification: TradeClassification;
      strategyType: StrategyType;
      exchange: ExchangeSegment;
      symbol: string;
      instrumentType: OptionType;
      strikePrice: number | null;
      expiryDate: string | null;
      side: OrderSide;
      orderType: OrderType;
      quantity: number;
      lotSize: number;
      limitPrice: number | null;
      stopLossPrice: number | null;
      filledPrice: number | null;
      estimatedRiskAmount: number;
      estimatedCostsAmount: number;
      spreadLegs: SpreadLegInput[] | null;
      status: OrderStatus;
      rejectionReason: string | null;
    },
    conn?: PoolConnection
  ): Promise<PaperOrder> {
    const id = crypto.randomUUID();
    const sql = `INSERT INTO paper_orders (
        id, user_id, risk_profile_id, trading_plan_id, adaptive_recommendation_id, trading_mode,
        trade_classification, strategy_type,
        exchange, symbol, instrument_type, strike_price, expiry_date,
        side, order_type, quantity, lot_size, limit_price, stop_loss_price,
        filled_price, estimated_risk_amount, estimated_costs_amount, spread_legs_json,
        status, rejection_reason
      ) VALUES (?, ?, ?, ?, ?, 'PAPER', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const params = [
      id,
      input.userId,
      input.riskProfileId,
      input.tradingPlanId,
      input.adaptiveRecommendationId ?? null,
      input.tradeClassification,
      input.strategyType,
      input.exchange,
      input.symbol,
      input.instrumentType,
      input.strikePrice,
      input.expiryDate,
      input.side,
      input.orderType,
      input.quantity,
      input.lotSize,
      input.limitPrice,
      input.stopLossPrice,
      input.filledPrice,
      input.estimatedRiskAmount,
      input.estimatedCostsAmount,
      input.spreadLegs ? JSON.stringify(input.spreadLegs) : null,
      input.status,
      input.rejectionReason,
    ];

    if (conn) {
      await conn.execute(sql, params);
      const [rows] = await conn.execute<OrderRow[]>(
        `SELECT * FROM paper_orders WHERE id = ? LIMIT 1`,
        [id]
      );
      return mapOrderRow(rows[0]!);
    }

    await executeStatement(sql, params);
    const rows = await queryRows<OrderRow[]>(`SELECT * FROM paper_orders WHERE id = ? LIMIT 1`, [
      id,
    ]);
    return mapOrderRow(rows[0]!);
  },

  async listPositions(userId: string): Promise<PaperPosition[]> {
    const rows = await queryRows<PositionRow[]>(
      `SELECT * FROM paper_positions WHERE user_id = ? ORDER BY is_open DESC, opened_at DESC`,
      [userId]
    );
    return rows.map(mapPositionRow);
  },

  async listOpenPositionsWithConn(conn: PoolConnection, userId: string): Promise<PaperPosition[]> {
    const [rows] = await conn.execute<PositionRow[]>(
      `SELECT * FROM paper_positions WHERE user_id = ? AND is_open = 1`,
      [userId]
    );
    return rows.map(mapPositionRow);
  },

  async listClosedPositionsAsc(userId: string): Promise<PaperPosition[]> {
    const rows = await queryRows<PositionRow[]>(
      `SELECT * FROM paper_positions WHERE user_id = ? AND is_open = 0 ORDER BY closed_at ASC`,
      [userId]
    );
    return rows.map(mapPositionRow);
  },

  async countOpenPositions(userId: string): Promise<number> {
    const rows = await queryRows<(RowDataPacket & { total: number })[]>(
      `SELECT COUNT(*) AS total FROM paper_positions WHERE user_id = ? AND is_open = 1`,
      [userId]
    );
    return Number(rows[0]?.total ?? 0);
  },

  async findPositionByIdAndUser(id: string, userId: string): Promise<PaperPosition | null> {
    const rows = await queryRows<PositionRow[]>(
      `SELECT * FROM paper_positions WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    return rows[0] ? mapPositionRow(rows[0]) : null;
  },

  async findPositionByIdAndUserForUpdate(
    conn: PoolConnection,
    id: string,
    userId: string
  ): Promise<PaperPosition | null> {
    const [rows] = await conn.execute<PositionRow[]>(
      `SELECT * FROM paper_positions WHERE id = ? AND user_id = ? LIMIT 1 FOR UPDATE`,
      [id, userId]
    );
    return rows[0] ? mapPositionRow(rows[0]) : null;
  },

  async findOrderByIdAndUser(id: string, userId: string): Promise<PaperOrder | null> {
    const rows = await queryRows<OrderRow[]>(
      `SELECT * FROM paper_orders WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    return rows[0] ? mapOrderRow(rows[0]) : null;
  },

  async createPosition(
    input: {
      userId: string;
      riskProfileId: string | null;
      tradingPlanId: string | null;
      tradeClassification: TradeClassification;
      strategyType: StrategyType;
      exchange: ExchangeSegment;
      symbol: string;
      instrumentType: OptionType;
      strikePrice: number | null;
      expiryDate: string | null;
      side: OrderSide;
      quantity: number;
      lotSize: number;
      averagePrice: number;
      stopLossPrice: number | null;
      targetPrice: number | null;
      estimatedRiskAmount: number;
      estimatedCostsAmount: number;
      spreadLegs: SpreadLegInput[] | null;
    },
    conn: PoolConnection
  ): Promise<PaperPosition> {
    const id = crypto.randomUUID();
    await conn.execute(
      `INSERT INTO paper_positions (
        id, user_id, risk_profile_id, trading_plan_id, trade_classification, strategy_type,
        exchange, symbol, instrument_type, strike_price, expiry_date, side, quantity, lot_size,
        average_price, last_price, stop_loss_price, target_price,
        estimated_risk_amount, estimated_costs_amount, spread_legs_json, realized_pnl, is_open
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1)`,
      [
        id,
        input.userId,
        input.riskProfileId,
        input.tradingPlanId,
        input.tradeClassification,
        input.strategyType,
        input.exchange,
        input.symbol,
        input.instrumentType,
        input.strikePrice,
        input.expiryDate,
        input.side,
        input.quantity,
        input.lotSize,
        input.averagePrice,
        input.averagePrice,
        input.stopLossPrice,
        input.targetPrice,
        input.estimatedRiskAmount,
        input.estimatedCostsAmount,
        input.spreadLegs ? JSON.stringify(input.spreadLegs) : null,
      ]
    );
    const [rows] = await conn.execute<PositionRow[]>(
      `SELECT * FROM paper_positions WHERE id = ? LIMIT 1`,
      [id]
    );
    return mapPositionRow(rows[0]!);
  },

  async updatePositionMark(
    id: string,
    userId: string,
    lastPrice: number,
    stopLossPrice: number | null,
    targetPrice: number | null,
    estimatedRiskAmount?: number
  ): Promise<PaperPosition | null> {
    if (estimatedRiskAmount !== undefined) {
      await executeStatement(
        `UPDATE paper_positions SET last_price = ?, stop_loss_price = ?, target_price = ?, estimated_risk_amount = ?
         WHERE id = ? AND user_id = ? AND is_open = 1`,
        [lastPrice, stopLossPrice, targetPrice, estimatedRiskAmount, id, userId]
      );
    } else {
      await executeStatement(
        `UPDATE paper_positions SET last_price = ?, stop_loss_price = ?, target_price = ?
         WHERE id = ? AND user_id = ? AND is_open = 1`,
        [lastPrice, stopLossPrice, targetPrice, id, userId]
      );
    }
    return this.findPositionByIdAndUser(id, userId);
  },

  async closePositionWithConn(
    conn: PoolConnection,
    id: string,
    userId: string,
    exitPrice: number,
    realizedPnl: number
  ): Promise<PaperPosition> {
    await conn.execute(
      `UPDATE paper_positions SET
        last_price = ?,
        realized_pnl = ?,
        is_open = 0,
        closed_at = CURRENT_TIMESTAMP(3)
       WHERE id = ? AND user_id = ? AND is_open = 1`,
      [exitPrice, realizedPnl, id, userId]
    );
    const [rows] = await conn.execute<PositionRow[]>(
      `SELECT * FROM paper_positions WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    return mapPositionRow(rows[0]!);
  },
};

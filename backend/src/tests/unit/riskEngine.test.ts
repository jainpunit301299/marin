import { describe, expect, it } from 'vitest';
import type { TradingRiskProfile } from '../../shared';
import { DynamicRiskEngine } from '../../modules/risk/risk.engine';

const baseProfile: TradingRiskProfile = {
  id: 'prof-1',
  userId: 'user-1',
  profileName: 'Dynamic Test Profile',
  tradingMode: 'PAPER',
  baseCurrency: 'INR',
  capitalAllocated: 500000,
  maxDailyLossPct: 2,
  maxDailyLossAbs: 10000,
  maxRiskPerTradePct: 1,
  maxOpenPositions: 3,
  maxTradesPerDay: 6,
  profitLockEnabled: false,
  profitLockTriggerPct: null,
  trailingDrawdownPct: null,
  customRules: {},
  isActive: true,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe('DynamicRiskEngine', () => {
  const engine = new DynamicRiskEngine();

  it('rejects LIVE mode when only PAPER mode is permitted', () => {
    const result = engine.evaluateOrder(
      {
        tradingMode: 'LIVE',
        symbol: 'NIFTY26NOV24000CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        entryPrice: 120,
        stopLossPrice: 100,
        currentOpenPositionsCount: 0,
        tradesExecutedToday: 0,
        realizedPnlToday: 0,
      },
      baseProfile
    );
    expect(result.allowed).toBe(false);
    expect(result.violations.some((v) => v.rule === 'PHASE_PAPER_ONLY')).toBe(true);
  });

  it('allows compliant paper order within dynamic profile limits', () => {
    const result = engine.evaluateOrder(
      {
        tradingMode: 'PAPER',
        symbol: 'NIFTY26NOV24000CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        entryPrice: 120,
        stopLossPrice: 100, // risk = 1500 <= 5000 (1% of 500000)
        currentOpenPositionsCount: 1,
        tradesExecutedToday: 2,
        realizedPnlToday: -2000,
      },
      baseProfile
    );
    expect(result.allowed).toBe(true);
    expect(result.estimatedRiskAmount).toBe(1500);
  });

  it('rejects order breaching daily loss and max open positions', () => {
    const result = engine.evaluateOrder(
      {
        tradingMode: 'PAPER',
        symbol: 'NIFTY26NOV24000PE',
        exchange: 'NSE_FO',
        instrumentType: 'PE',
        side: 'BUY',
        quantity: 75,
        entryPrice: 120,
        stopLossPrice: 100,
        currentOpenPositionsCount: 3,
        tradesExecutedToday: 6,
        realizedPnlToday: -10500,
      },
      baseProfile
    );
    expect(result.allowed).toBe(false);
    const rules = result.violations.map((v) => v.rule);
    expect(rules).toContain('MAX_OPEN_POSITIONS');
    expect(rules).toContain('MAX_TRADES_PER_DAY');
    expect(rules).toContain('MAX_DAILY_LOSS');
  });

  it('evaluates dynamic Profit Protection arming and trailing floor breach', () => {
    const profileWithProtection: TradingRiskProfile = {
      ...baseProfile,
      profitLockEnabled: true,
      profitLockTriggerPct: 2, // 2% of 500000 = 10000
      trailingDrawdownPct: 0.5, // 0.5% of 500000 = 2500
    };

    // Peak not reached yet
    const notArmed = engine.evaluateProfitProtection(profileWithProtection, 6000, 6000);
    expect(notArmed.triggered).toBe(false);
    expect(notArmed.triggerThresholdAmount).toBe(10000);

    // Peak reached (12000), current P&L still above floor (12000 - 2500 = 9500)
    const armedSafe = engine.evaluateProfitProtection(profileWithProtection, 10200, 12000);
    expect(armedSafe.triggered).toBe(false);
    expect(armedSafe.trailingFloorAmount).toBe(9500);

    // Current P&L drops to floor -> triggered
    const breached = engine.evaluateProfitProtection(profileWithProtection, 9500, 12000);
    expect(breached.triggered).toBe(true);
  });

  it('blocks new orders when dailyLossLocked or profitLockTriggered is active', () => {
    const res = engine.evaluateOrder(
      {
        tradingMode: 'PAPER',
        symbol: 'NIFTY26NOV24000CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        entryPrice: 120,
        stopLossPrice: 100,
        currentOpenPositionsCount: 0,
        tradesExecutedToday: 1,
        realizedPnlToday: 0,
        profitLockTriggered: true,
        dailyLossLocked: true,
      },
      baseProfile
    );
    expect(res.allowed).toBe(false);
    const rules = res.violations.map((v) => v.rule);
    expect(rules).toContain('PROFIT_PROTECTION_LOCKED');
    expect(rules).toContain('DAILY_LOSS_LOCKED');
  });
});

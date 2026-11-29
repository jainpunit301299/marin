import { describe, expect, it } from 'vitest';
import type {
  AdaptiveRiskSettings,
  PaperPosition,
  TradingPlan,
  TradingPlanConfig,
} from '@ptrm/shared';
import { analyzePersonalPerformance } from '../../modules/adaptive/performance.analyzer';
import { computeAdaptiveRecommendation } from '../../modules/adaptive/adaptive.engine';

function makePlanConfig(): TradingPlanConfig {
  return {
    capitalRisk: {
      tradingCapital: 500000,
      capitalMode: 'FIXED',
      riskPerTradeMode: 'PERCENTAGE',
      riskPerTradeValue: 1, // ₹5,000 hard max per trade
      dailyMaxLossMode: 'PERCENTAGE',
      dailyMaxLossValue: 3, // ₹15,000
      maxTotalOpenRiskMode: 'PERCENTAGE',
      maxTotalOpenRiskValue: 2, // ₹10,000
      maxTradesPerDay: 6,
      maxOpenPositions: 3,
      maxConsecutiveLosses: 3,
      weeklyMaxLossAmount: 30000,
      monthlyMaxLossAmount: 80000,
      costs: {
        brokeragePerOrder: 20,
        taxesAndChargesPct: 0.05,
        slippagePct: 0.1,
        includeCostsInRisk: true,
      },
      session: {
        timezone: 'Asia/Kolkata',
        startTime: '09:15',
        endTime: '15:30',
        enforceSessionWindow: false,
        resetTimeIST: '09:00',
      },
    },
    primaryReserve: {
      enabled: true,
      reservedPctOfDailyBudget: 70, // ₹10,500
      exploratoryPctOfDailyBudget: 20, // ₹3,000
      unallocatedBufferPct: 10,
      protectPrimaryReserve: true,
      postLossBehavior: 'KEEP_LOCKED_RESERVE',
      resetOnSessionStart: true,
    },
    counterDirectionalGuard: {
      enabled: true,
      allowCounterDirectional: true,
      allowExperimental: true,
      maxRiskPerCounterTradeMode: 'FIXED_AMOUNT',
      maxRiskPerCounterTradeValue: 2500,
      maxCounterTradesPerDay: 2,
      counterRiskBudgetMode: 'PERCENTAGE_OF_DAILY',
      counterRiskBudgetValue: 20,
      cooldownMinutesAfterLoss: 15,
      consecutiveLossThreshold: 2,
      consecutiveLossAction: 'BLOCK_COUNTER_ONLY',
      blockCounterIfPrimaryReserveUntouched: false,
      enforcementMode: 'BLOCK',
    },
    tradingModes: {
      allowedMode: 'BOTH',
      allowNakedShortOptions: false,
      spreadTemplates: [
        {
          templateType: 'BULL_CALL_SPREAD',
          enabled: true,
          defaultLots: 1,
          lotSize: 75,
          minRewardToRiskRatio: 1.0,
          maxRiskPerSpreadAmount: 6000,
        },
      ],
    },
    profitProtection: {
      enabled: false,
      pnlMethodology: 'NET_AFTER_COSTS',
      activationThresholdMode: 'FIXED_AMOUNT',
      activationThresholdValue: null,
      peakProfitLockPct: null,
      fixedProfitFloor: null,
      trailingDrawdownMode: 'FIXED_AMOUNT',
      trailingDrawdownValue: null,
      stepwiseLocks: [],
    },
    strategyRules: {
      preferredSetups: ['ORB'],
      entryChecklist: [],
      exitRules: [],
      maxSlippageTolerancePct: null,
      allowAveragingDown: false,
    },
  };
}

function makePlan(config: TradingPlanConfig): TradingPlan {
  return {
    id: 'plan-1',
    userId: 'user-1',
    riskProfileId: null,
    planDate: '2026-11-27',
    title: 'Adaptive Test Plan',
    planType: 'DAILY',
    marketBias: 'BULLISH',
    instruments: ['NIFTY'],
    rules: [],
    status: 'ACTIVE',
    isActive: true,
    version: 1,
    config,
    notes: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function makeSettings(overrides?: Partial<AdaptiveRiskSettings>): AdaptiveRiskSettings {
  return {
    id: 'set-1',
    userId: 'user-1',
    riskMode: 'BALANCED',
    minReliableSampleSize: 20,
    minRequiredRrDefault: 1.5,
    customRiskMultiplier: 1.0,
    reduceSizeDrawdownPct: 50,
    scalingRules: {
      conservativeMultiplier: 0.5,
      balancedMultiplier: 0.85,
      aggressiveMaxMultiplier: 1.0,
      streakPenaltyPerLossPct: 15,
      lowSampleCapMultiplier: 0.65,
      negativeExpectancyCapMultiplier: 0.5,
    },
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeClosedTrades(count: number, winEveryN = 2): PaperPosition[] {
  return Array.from({ length: count }, (_, i) => {
    const isWin = i % winEveryN === 0;
    return {
      id: `pos-${i}`,
      userId: 'user-1',
      riskProfileId: null,
      tradingPlanId: 'plan-1',
      tradeClassification: i % 3 === 0 ? 'COUNTER_DIRECTIONAL' : 'PRIMARY_SETUP',
      strategyType: 'OPTIONS_BUYING',
      symbol: 'NIFTY26DEC24500CE',
      exchange: 'NSE_FO',
      instrumentType: 'CE',
      strikePrice: 24500,
      expiryDate: '2026-12-31',
      side: 'BUY',
      quantity: 75,
      lotSize: 75,
      averagePrice: 120,
      lastPrice: isWin ? 160 : 100,
      stopLossPrice: 100,
      targetPrice: 160,
      estimatedRiskAmount: 1500,
      estimatedCostsAmount: 50,
      spreadLegs: null,
      unrealizedPnl: 0,
      realizedPnl: isWin ? 2950 : -1550,
      isOpen: false,
      openedAt: '2026-11-27T04:00:00.000Z', // 09:30 IST
      closedAt: new Date(Date.UTC(2026, 10, 27, 4, 15 + i)).toISOString(),
    };
  });
}

describe('Adaptive Risk–Reward Engine & Performance Analyzer', () => {
  it('flags insufficient sample sizes instead of treating small samples as reliable', () => {
    const smallReport = analyzePersonalPerformance(makeClosedTrades(3), [], [], 20);
    expect(smallReport.overall.sampleSize).toBe(3);
    expect(smallReport.overall.reliability).toBe('INSUFFICIENT_SAMPLE');
    expect(smallReport.overall.reliabilityWarning).toMatch(/minimum 20 trades/i);

    const establishedReport = analyzePersonalPerformance(makeClosedTrades(24), [], [], 20);
    expect(establishedReport.overall.reliability).toBe('ESTABLISHED');
    expect(establishedReport.overall.reliabilityWarning).toBeNull();
    expect(establishedReport.overall.profitFactor).toBeGreaterThan(1);
    expect(establishedReport.overall.avgRMultiple).toBeGreaterThan(0);
    expect(establishedReport.bySession[0]?.key).toBe('MORNING_OPEN');
  });

  it('caps AGGRESSIVE and CUSTOM (>1.0) modes so hard Trading Plan limits are never bypassed', () => {
    const config = makePlanConfig();
    const plan = makePlan(config);
    const trades = makeClosedTrades(22);
    const perf = analyzePersonalPerformance(trades, [], [], 20);

    const rec = computeAdaptiveRecommendation({
      input: {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        exchange: 'NSE_FO',
        symbol: 'NIFTY26DEC24500CE',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 375, // 5 lots * 75 -> SL 20 pts = ₹7,500 > ₹5,000 cap
        lotSize: 75,
        entryPrice: 120,
        stopLossPrice: 100,
        targetPrice: 165,
        riskModeOverride: 'CUSTOM',
      },
      settings: makeSettings({ riskMode: 'CUSTOM', customRiskMultiplier: 1.5 }),
      activePlan: plan,
      fallbackProfile: null,
      snapshot: {
        tradeDate: '2026-11-27',
        realizedPnl: 0,
        peakRealizedPnl: 0,
        tradesCount: 0,
        counterTradesCount: 0,
        consecutiveLosses: 0,
        lastLossAt: null,
        cooldownUntil: null,
        primaryRiskConsumed: 0,
        counterRiskConsumed: 0,
        experimentalRiskConsumed: 0,
        stepwiseLockedFloor: null,
        profitLockTriggered: false,
        dailyLossLocked: false,
        lockedReason: null,
        updatedAt: new Date().toISOString(),
      },
      openPositionsCount: 0,
      currentOpenRiskAmount: 0,
      currentOpenUnrealizedPnl: 0,
      weeklyRealizedPnl: 0,
      monthlyRealizedPnl: 0,
      cumulativeRealizedPnl: 0,
      performance: perf,
    });

    expect(rec.suggestedRiskAmount).toBeLessThanOrEqual(5000);
    expect(rec.decision).toBe('REDUCE_POSITION_SIZE');
    expect(rec.suggestedQuantity).toBeLessThan(375);
    expect(rec.warnings.some((w) => w.includes('clamped'))).toBe(true);
  });

  it('reduces suggested size during losing streaks and high daily drawdown', () => {
    const config = makePlanConfig();
    const plan = makePlan(config);
    const perf = analyzePersonalPerformance(makeClosedTrades(24), [], [], 20);

    const rec = computeAdaptiveRecommendation({
      input: {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        exchange: 'NSE_FO',
        symbol: 'NIFTY26DEC24500CE',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 225, // 3 lots
        lotSize: 75,
        entryPrice: 120,
        stopLossPrice: 110, // 10 pts = ₹750/lot + costs (~₹790) -> fits 1 lot inside ₹1,190 adaptive risk
        targetPrice: 170,
      },
      settings: makeSettings({ riskMode: 'BALANCED' }),
      activePlan: plan,
      fallbackProfile: null,
      snapshot: {
        tradeDate: '2026-11-27',
        realizedPnl: -9000, // 60% of ₹15,000 daily budget (> 50% threshold)
        peakRealizedPnl: 0,
        tradesCount: 2,
        counterTradesCount: 0,
        consecutiveLosses: 2,
        lastLossAt: new Date().toISOString(),
        cooldownUntil: null,
        primaryRiskConsumed: 6000,
        counterRiskConsumed: 0,
        experimentalRiskConsumed: 0,
        stepwiseLockedFloor: null,
        profitLockTriggered: false,
        dailyLossLocked: false,
        lockedReason: null,
        updatedAt: new Date().toISOString(),
      },
      openPositionsCount: 0,
      currentOpenRiskAmount: 0,
      currentOpenUnrealizedPnl: 0,
      weeklyRealizedPnl: -9000,
      monthlyRealizedPnl: -9000,
      cumulativeRealizedPnl: 0,
      performance: perf,
    });

    expect(rec.suggestedRiskAmount).toBeLessThan(2500);
    expect(rec.decision).toBe('REDUCE_POSITION_SIZE');
    expect(rec.suggestedLots).toBeLessThanOrEqual(1);
  });

  it('returns WAIT_MODIFY_SETUP for inadequate RR after costs or missing stop-loss', () => {
    const config = makePlanConfig();
    const plan = makePlan(config);
    const perf = analyzePersonalPerformance(makeClosedTrades(22), [], [], 20);

    const lowRr = computeAdaptiveRecommendation({
      input: {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        exchange: 'NSE_FO',
        symbol: 'NIFTY26DEC24500CE',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 120,
        stopLossPrice: 100,
        targetPrice: 130, // 0.5R < min 1.5R
      },
      settings: makeSettings(),
      activePlan: plan,
      fallbackProfile: null,
      snapshot: {
        tradeDate: '2026-11-27',
        realizedPnl: 0,
        peakRealizedPnl: 0,
        tradesCount: 0,
        counterTradesCount: 0,
        consecutiveLosses: 0,
        lastLossAt: null,
        cooldownUntil: null,
        primaryRiskConsumed: 0,
        counterRiskConsumed: 0,
        experimentalRiskConsumed: 0,
        stepwiseLockedFloor: null,
        profitLockTriggered: false,
        dailyLossLocked: false,
        lockedReason: null,
        updatedAt: new Date().toISOString(),
      },
      openPositionsCount: 0,
      currentOpenRiskAmount: 0,
      currentOpenUnrealizedPnl: 0,
      weeklyRealizedPnl: 0,
      monthlyRealizedPnl: 0,
      cumulativeRealizedPnl: 0,
      performance: perf,
    });

    expect(lowRr.decision).toBe('WAIT_MODIFY_SETUP');
    expect(lowRr.targetMethodologyLabel).toBe('MATHEMATICAL_SUGGESTION');
    expect(lowRr.suggestedTargets.every((t) => t.isMathematicalSuggestion)).toBe(true);
    expect(lowRr.breakevenWinRatePct).toBeGreaterThan(50);
  });

  it('calculates defined-risk spread breakevens and rejects naked short options', () => {
    const config = makePlanConfig();
    const plan = makePlan(config);
    const perf = analyzePersonalPerformance(makeClosedTrades(22), [], [], 20);

    const spreadRec = computeAdaptiveRecommendation({
      input: {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'BULL_CALL_SPREAD',
        exchange: 'NSE_FO',
        symbol: 'NIFTY',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 60,
        spreadLegs: [
          {
            symbol: 'NIFTY_24500CE',
            optionType: 'CE',
            side: 'BUY',
            strikePrice: 24500,
            expiryDate: '2026-12-31',
            price: 120,
            quantity: 75,
            lotSize: 75,
          },
          {
            symbol: 'NIFTY_24700CE',
            optionType: 'CE',
            side: 'SELL',
            strikePrice: 24700,
            expiryDate: '2026-12-31',
            price: 60,
            quantity: 75,
            lotSize: 75,
          },
        ],
      },
      settings: makeSettings({ minRequiredRrDefault: 1.2 }),
      activePlan: plan,
      fallbackProfile: null,
      snapshot: {
        tradeDate: '2026-11-27',
        realizedPnl: 0,
        peakRealizedPnl: 0,
        tradesCount: 0,
        counterTradesCount: 0,
        consecutiveLosses: 0,
        lastLossAt: null,
        cooldownUntil: null,
        primaryRiskConsumed: 0,
        counterRiskConsumed: 0,
        experimentalRiskConsumed: 0,
        stepwiseLockedFloor: null,
        profitLockTriggered: false,
        dailyLossLocked: false,
        lockedReason: null,
        updatedAt: new Date().toISOString(),
      },
      openPositionsCount: 0,
      currentOpenRiskAmount: 0,
      currentOpenUnrealizedPnl: 0,
      weeklyRealizedPnl: 0,
      monthlyRealizedPnl: 0,
      cumulativeRealizedPnl: 0,
      performance: perf,
    });

    expect(spreadRec.targetMethodologyLabel).toBe('SPREAD_STRUCTURE');
    expect(spreadRec.spreadBreakevens).toEqual([24560]); // 24500 + (120-60)
    expect(spreadRec.potentialGrossProfit).toBe(10500); // (200-60)*75

    const nakedRec = computeAdaptiveRecommendation({
      input: {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        exchange: 'NSE_FO',
        symbol: 'NIFTY26DEC24500CE',
        instrumentType: 'CE',
        side: 'SELL',
        quantity: 75,
        lotSize: 75,
        entryPrice: 120,
        stopLossPrice: 140,
      },
      settings: makeSettings(),
      activePlan: plan,
      fallbackProfile: null,
      snapshot: {
        tradeDate: '2026-11-27',
        realizedPnl: 0,
        peakRealizedPnl: 0,
        tradesCount: 0,
        counterTradesCount: 0,
        consecutiveLosses: 0,
        lastLossAt: null,
        cooldownUntil: null,
        primaryRiskConsumed: 0,
        counterRiskConsumed: 0,
        experimentalRiskConsumed: 0,
        stepwiseLockedFloor: null,
        profitLockTriggered: false,
        dailyLossLocked: false,
        lockedReason: null,
        updatedAt: new Date().toISOString(),
      },
      openPositionsCount: 0,
      currentOpenRiskAmount: 0,
      currentOpenUnrealizedPnl: 0,
      weeklyRealizedPnl: 0,
      monthlyRealizedPnl: 0,
      cumulativeRealizedPnl: 0,
      performance: perf,
    });

    expect(nakedRec.decision).toBe('REJECT');
    expect(nakedRec.reasons.some((r) => r.includes('NAKED_SHORT_OPTIONS_FORBIDDEN'))).toBe(true);
  });
});

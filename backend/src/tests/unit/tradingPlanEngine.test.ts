import { describe, expect, it } from 'vitest';
import {
  tradingPlanConfigSchema,
  type TradingPlan,
  type TradingPlanConfig,
} from '../../shared';
import { DynamicRiskEngine } from '../../modules/risk/risk.engine';
import {
  calculateAggregateOpenRisk,
  calculateBuyingTradeRisk,
  calculateRemainingPositionRisk,
  validateAndCalculateSpread,
} from '../../modules/risk/spread.calculator';
import { validatePlanActivationTransition } from '../../modules/plans/plans.service';
import {
  getEndOfMonthIST,
  getEndOfWeekIST,
  getISTDateString,
  getStartOfMonthIST,
  getStartOfWeekIST,
} from '../../utils/ist';

function makeValidPlanConfig(overrides?: Partial<TradingPlanConfig>): TradingPlanConfig {
  const base: TradingPlanConfig = {
    capitalRisk: {
      tradingCapital: 500000,
      capitalMode: 'FIXED',
      riskPerTradeMode: 'PERCENTAGE',
      riskPerTradeValue: 1, // ₹5,000
      dailyMaxLossMode: 'PERCENTAGE',
      dailyMaxLossValue: 3, // ₹15,000
      maxTotalOpenRiskMode: 'PERCENTAGE',
      maxTotalOpenRiskValue: 2, // ₹10,000
      maxTradesPerDay: 5,
      maxOpenPositions: 3,
      maxConsecutiveLosses: 3,
      weeklyMaxLossAmount: 35000,
      monthlyMaxLossAmount: 90000,
      costs: {
        brokeragePerOrder: 20,
        taxesAndChargesPct: 0.05,
        slippagePct: 0.1,
        includeCostsInRisk: false,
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
      unallocatedBufferPct: 10, // ₹1,500
      protectPrimaryReserve: true,
      postLossBehavior: 'KEEP_LOCKED_RESERVE',
      resetOnSessionStart: true,
    },
    counterDirectionalGuard: {
      enabled: true,
      allowCounterDirectional: true,
      allowExperimental: true,
      maxRiskPerCounterTradeMode: 'FIXED_AMOUNT',
      maxRiskPerCounterTradeValue: 2000,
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
          minRewardToRiskRatio: 1.2,
          maxRiskPerSpreadAmount: 6000,
        },
        {
          templateType: 'BEAR_CALL_SPREAD',
          enabled: true,
          defaultLots: 1,
          lotSize: 75,
          minRewardToRiskRatio: null,
          maxRiskPerSpreadAmount: null,
        },
        {
          templateType: 'BULL_PUT_SPREAD',
          enabled: true,
          defaultLots: 1,
          lotSize: 75,
          minRewardToRiskRatio: null,
          maxRiskPerSpreadAmount: null,
        },
        {
          templateType: 'BEAR_PUT_SPREAD',
          enabled: true,
          defaultLots: 1,
          lotSize: 75,
          minRewardToRiskRatio: null,
          maxRiskPerSpreadAmount: null,
        },
      ],
    },
    profitProtection: {
      enabled: true,
      pnlMethodology: 'NET_AFTER_COSTS',
      activationThresholdMode: 'FIXED_AMOUNT',
      activationThresholdValue: 10000,
      peakProfitLockPct: 60,
      fixedProfitFloor: 4000,
      trailingDrawdownMode: 'FIXED_AMOUNT',
      trailingDrawdownValue: 3000,
      stepwiseLocks: [{ triggerProfitAmount: 15000, lockedFloorAmount: 10000 }],
    },
    strategyRules: {
      preferredSetups: ['ORB'],
      entryChecklist: ['15m trend aligned'],
      exitRules: ['Respect SL'],
      maxSlippageTolerancePct: 1,
      allowAveragingDown: false,
    },
  };

  return { ...base, ...overrides };
}

describe('TradingPlanBuilder & DynamicRiskEngine Integration', () => {
  const engine = new DynamicRiskEngine();

  it('1. Enforces Primary Risk Reserve and prevents Exploratory trades from consuming it', () => {
    const config = makeValidPlanConfig();
    const budget = engine.computePlanBudgetSummary(
      config,
      { primaryRiskConsumed: 3000, counterRiskConsumed: 2500, experimentalRiskConsumed: 0 },
      0
    );
    expect(budget.primaryReservedBudget).toBe(10500);
    expect(budget.primaryAvailableRisk).toBe(7500);
    expect(budget.exploratoryBudget).toBe(3000);
    expect(budget.exploratoryAvailableRisk).toBe(500);

    // Counter trade of ₹1,500 exceeds ₹500 remaining exploratory budget even though Primary Reserve has ₹7,500 left
    const res = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'COUNTER_DIRECTIONAL',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500PE',
        exchange: 'NSE_FO',
        instrumentType: 'PE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 120,
        stopLossPrice: 100, // risk = ₹1,500
        currentOpenPositionsCount: 0,
        tradesExecutedToday: 2,
        counterTradesExecutedToday: 1,
        realizedPnlToday: 0,
        primaryRiskConsumed: 3000,
        counterRiskConsumed: 2500,
        experimentalRiskConsumed: 0,
      },
      config
    );
    expect(res.allowed).toBe(false);
    expect(res.violations.some((v) => v.rule === 'EXPLORATORY_BUDGET_EXHAUSTED')).toBe(true);
  });

  it('2. Enforces Counter-Directional risk cap, max counter trades/day, and post-loss cooldown', () => {
    const config = makeValidPlanConfig();
    const futureCooldown = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const res = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'COUNTER_DIRECTIONAL',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500PE',
        exchange: 'NSE_FO',
        instrumentType: 'PE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 140,
        stopLossPrice: 100, // risk = ₹3,000 > ₹2,000 counter cap
        currentOpenPositionsCount: 0,
        tradesExecutedToday: 2,
        counterTradesExecutedToday: 2, // reached cap of 2
        cooldownUntil: futureCooldown,
        realizedPnlToday: -1000,
      },
      config
    );
    expect(res.allowed).toBe(false);
    const rules = res.violations.map((v) => v.rule);
    expect(rules).toContain('POST_LOSS_COOLDOWN');
    expect(rules).toContain('MAX_COUNTER_TRADES_PER_DAY');
    expect(rules).toContain('MAX_COUNTER_TRADE_RISK');
  });

  it('3. Enforces Daily, Weekly, and Monthly loss limits including open unrealized drawdown', () => {
    const config = makeValidPlanConfig();
    const res = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 120,
        stopLossPrice: 100,
        currentOpenPositionsCount: 1,
        currentOpenUnrealizedPnl: -5500,
        tradesExecutedToday: 1,
        realizedPnlToday: -10000, // effective daily = -15500 <= -15000
        weeklyRealizedPnl: -36000,
        monthlyRealizedPnl: -91000,
      },
      config
    );
    expect(res.allowed).toBe(false);
    const rules = res.violations.map((v) => v.rule);
    expect(rules).toContain('MAX_DAILY_LOSS');
    expect(rules).toContain('MAX_WEEKLY_LOSS');
    expect(rules).toContain('MAX_MONTHLY_LOSS');
  });

  it('4. Enforces Total Open Risk limit across existing open positions', () => {
    const config = makeValidPlanConfig(); // maxTotalOpenRisk = ₹10,000
    const res = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 140,
        stopLossPrice: 100, // ₹3,000
        currentOpenPositionsCount: 1,
        currentOpenRiskAmount: 8000, // 8000 + 3000 = 11000 > 10000
        tradesExecutedToday: 1,
        realizedPnlToday: 0,
      },
      config
    );
    expect(res.allowed).toBe(false);
    expect(res.violations.some((v) => v.rule === 'MAX_TOTAL_OPEN_RISK')).toBe(true);
  });

  it('5. Enforces Consecutive Losses on both session and counter-directional guard', () => {
    const config = makeValidPlanConfig();
    const counterBlocked = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'COUNTER_DIRECTIONAL',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500PE',
        exchange: 'NSE_FO',
        instrumentType: 'PE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 110,
        stopLossPrice: 100,
        currentOpenPositionsCount: 0,
        tradesExecutedToday: 2,
        consecutiveLosses: 2,
        realizedPnlToday: -2000,
      },
      config
    );
    expect(counterBlocked.allowed).toBe(false);
    expect(
      counterBlocked.violations.some((v) => v.rule === 'CONSECUTIVE_LOSS_COUNTER_BLOCKED')
    ).toBe(true);

    const sessionBlocked = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 110,
        stopLossPrice: 100,
        currentOpenPositionsCount: 0,
        tradesExecutedToday: 3,
        consecutiveLosses: 3,
        realizedPnlToday: -3000,
      },
      config
    );
    expect(sessionBlocked.allowed).toBe(false);
    expect(sessionBlocked.violations.some((v) => v.rule === 'MAX_CONSECUTIVE_LOSSES')).toBe(true);
  });

  it('6. Enforces Max Trades Per Day', () => {
    const config = makeValidPlanConfig(); // maxTradesPerDay = 5
    const res = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 110,
        stopLossPrice: 100,
        currentOpenPositionsCount: 0,
        tradesExecutedToday: 5,
        realizedPnlToday: 0,
      },
      config
    );
    expect(res.allowed).toBe(false);
    expect(res.violations.some((v) => v.rule === 'MAX_TRADES_PER_DAY')).toBe(true);
  });

  it('7. Evaluates Profit Protection: fixed floor, peak %, trailing DD, and stepwise locks', () => {
    const config = makeValidPlanConfig();
    // Peak reached 15000 -> stepwise locks 10000, trailing = 12000, peakPct = 9000, fixed = 4000 -> max floor = 12000
    const safe = engine.evaluatePlanProfitProtection(config.profitProtection, 500000, 12500, 15000);
    expect(safe.triggered).toBe(false);
    expect(safe.effectiveFloorAmount).toBe(12000);

    const breached = engine.evaluatePlanProfitProtection(
      config.profitProtection,
      500000,
      11800,
      15000
    );
    expect(breached.triggered).toBe(true);
    expect(breached.stepwiseFloorAmount).toBe(10000);
  });

  it('8. Calculates Buying Risk accurately with SL, without SL, and with costs', () => {
    const withCosts = calculateBuyingTradeRisk(100, 80, 75, {
      brokeragePerOrder: 20,
      taxesAndChargesPct: 0.1,
      slippagePct: 0.2,
      includeCostsInRisk: true,
    });
    // rawRisk = 20*75 = 1500, brokerage = 40, taxes+slip = 7500*0.3% = 22.5 -> total = 1562.5
    expect(withCosts.rawRisk).toBe(1500);
    expect(withCosts.estimatedCosts).toBe(62.5);
    expect(withCosts.totalRisk).toBe(1562.5);

    const withoutSl = calculateBuyingTradeRisk(100, undefined, 75, {
      brokeragePerOrder: 0,
      taxesAndChargesPct: 0,
      slippagePct: 0,
      includeCostsInRisk: false,
    });
    expect(withoutSl.totalRisk).toBe(7500); // Full premium at risk
  });

  it('9. Validates Defined-Risk Spreads and strictly rejects Naked Short Options', () => {
    const costs = {
      brokeragePerOrder: 0,
      taxesAndChargesPct: 0,
      slippagePct: 0,
      includeCostsInRisk: false,
    };

    const bullCall = validateAndCalculateSpread(
      'BULL_CALL_SPREAD',
      [
        {
          symbol: 'NIFTY_24500CE',
          optionType: 'CE',
          side: 'BUY',
          strikePrice: 24500,
          expiryDate: '2026-12-31',
          price: 150,
          quantity: 75,
          lotSize: 75,
        },
        {
          symbol: 'NIFTY_24700CE',
          optionType: 'CE',
          side: 'SELL',
          strikePrice: 24700,
          expiryDate: '2026-12-31',
          price: 70,
          quantity: 75,
          lotSize: 75,
        },
      ],
      costs
    );
    expect(bullCall.valid).toBe(true);
    expect(bullCall.maxLoss).toBe(6000); // (150-70)*75
    expect(bullCall.maxProfit).toBe(9000); // (200-80)*75
    expect(bullCall.rewardToRiskRatio).toBe(1.5);

    const bullPut = validateAndCalculateSpread(
      'BULL_PUT_SPREAD',
      [
        {
          symbol: 'NIFTY_24500PE',
          optionType: 'PE',
          side: 'SELL',
          strikePrice: 24500,
          expiryDate: '2026-12-31',
          price: 140,
          quantity: 75,
          lotSize: 75,
        },
        {
          symbol: 'NIFTY_24300PE',
          optionType: 'PE',
          side: 'BUY',
          strikePrice: 24300,
          expiryDate: '2026-12-31',
          price: 80,
          quantity: 75,
          lotSize: 75,
        },
      ],
      costs
    );
    expect(bullPut.valid).toBe(true);
    expect(bullPut.isCreditSpread).toBe(true);
    expect(bullPut.maxProfit).toBe(4500);
    expect(bullPut.maxLoss).toBe(10500);

    // Naked short option rejected by Risk Engine
    const config = makeValidPlanConfig();
    const nakedShort = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'SELL',
        quantity: 75,
        lotSize: 75,
        entryPrice: 120,
        stopLossPrice: 140,
        currentOpenPositionsCount: 0,
        tradesExecutedToday: 0,
        realizedPnlToday: 0,
      },
      config
    );
    expect(nakedShort.allowed).toBe(false);
    expect(nakedShort.violations.some((v) => v.rule === 'NAKED_SHORT_OPTIONS_FORBIDDEN')).toBe(true);
  });

  it('10. Validates independent Capital & Risk limits without forced cross-field coupling', () => {
    const invalidReserve = makeValidPlanConfig();
    invalidReserve.primaryReserve.reservedPctOfDailyBudget = 80;
    invalidReserve.primaryReserve.exploratoryPctOfDailyBudget = 30;
    expect(tradingPlanConfigSchema.safeParse(invalidReserve).success).toBe(false);

    const invalidPctOver100 = makeValidPlanConfig();
    invalidPctOver100.capitalRisk.riskPerTradeValue = 105;
    expect(tradingPlanConfigSchema.safeParse(invalidPctOver100).success).toBe(false);

    const invalidSession = makeValidPlanConfig();
    invalidSession.capitalRisk.session.startTime = '15:30';
    invalidSession.capitalRisk.session.endTime = '09:15';
    expect(tradingPlanConfigSchema.safeParse(invalidSession).success).toBe(false);

    // Daily 2%, Weekly 6%, Monthly 20% on ₹1,00,000 capital
    const combo2620 = makeValidPlanConfig();
    combo2620.capitalRisk.tradingCapital = 100000;
    combo2620.capitalRisk.dailyMaxLossMode = 'PERCENTAGE';
    combo2620.capitalRisk.dailyMaxLossValue = 2;
    combo2620.capitalRisk.weeklyMaxLossMode = 'PERCENTAGE';
    combo2620.capitalRisk.weeklyMaxLossValue = 6;
    combo2620.capitalRisk.weeklyMaxLossAmount = 6000;
    combo2620.capitalRisk.monthlyMaxLossMode = 'PERCENTAGE';
    combo2620.capitalRisk.monthlyMaxLossValue = 20;
    combo2620.capitalRisk.monthlyMaxLossAmount = 20000;
    expect(tradingPlanConfigSchema.safeParse(combo2620).success).toBe(true);
    const b2620 = engine.computePlanBudgetSummary(combo2620, {}, 0);
    expect(b2620.dailyLossBudget).toBe(2000);
    expect(b2620.weeklyLossBudget).toBe(6000);
    expect(b2620.monthlyLossBudget).toBe(20000);

    // Daily 1%, Weekly 3%, Monthly 8% on ₹1,00,000 capital
    const combo138 = makeValidPlanConfig();
    combo138.capitalRisk.tradingCapital = 100000;
    combo138.capitalRisk.dailyMaxLossMode = 'PERCENTAGE';
    combo138.capitalRisk.dailyMaxLossValue = 1;
    combo138.capitalRisk.weeklyMaxLossMode = 'PERCENTAGE';
    combo138.capitalRisk.weeklyMaxLossValue = 3;
    combo138.capitalRisk.weeklyMaxLossAmount = 3000;
    combo138.capitalRisk.monthlyMaxLossMode = 'PERCENTAGE';
    combo138.capitalRisk.monthlyMaxLossValue = 8;
    combo138.capitalRisk.monthlyMaxLossAmount = 8000;
    expect(tradingPlanConfigSchema.safeParse(combo138).success).toBe(true);
    const b138 = engine.computePlanBudgetSummary(combo138, {}, 0);
    expect(b138.dailyLossBudget).toBe(1000);
    expect(b138.weeklyLossBudget).toBe(3000);
    expect(b138.monthlyLossBudget).toBe(8000);

    // Independent ₹ amounts: Daily ₹2,000, Weekly ₹5,000, Monthly ₹15,000
    const comboFixed = makeValidPlanConfig();
    comboFixed.capitalRisk.tradingCapital = 100000;
    comboFixed.capitalRisk.dailyMaxLossMode = 'FIXED_AMOUNT';
    comboFixed.capitalRisk.dailyMaxLossValue = 2000;
    comboFixed.capitalRisk.weeklyMaxLossMode = 'FIXED_AMOUNT';
    comboFixed.capitalRisk.weeklyMaxLossValue = 5000;
    comboFixed.capitalRisk.weeklyMaxLossAmount = 5000;
    comboFixed.capitalRisk.monthlyMaxLossMode = 'FIXED_AMOUNT';
    comboFixed.capitalRisk.monthlyMaxLossValue = 15000;
    comboFixed.capitalRisk.monthlyMaxLossAmount = 15000;
    expect(tradingPlanConfigSchema.safeParse(comboFixed).success).toBe(true);
    const bFixed = engine.computePlanBudgetSummary(comboFixed, {}, 0);
    expect(bFixed.dailyLossBudget).toBe(2000);
    expect(bFixed.weeklyLossBudget).toBe(5000);
    expect(bFixed.monthlyLossBudget).toBe(15000);
  });

  it('12. Triggers Daily, Weekly, and Monthly locks independently without daily reset clearing weekly/monthly totals', () => {
    const config = makeValidPlanConfig();
    config.capitalRisk.tradingCapital = 100000;
    config.capitalRisk.riskPerTradeMode = 'PERCENTAGE';
    config.capitalRisk.riskPerTradeValue = 1; // ₹1,000
    config.capitalRisk.maxTotalOpenRiskMode = 'PERCENTAGE';
    config.capitalRisk.maxTotalOpenRiskValue = 5; // ₹5,000
    config.capitalRisk.dailyMaxLossMode = 'PERCENTAGE';
    config.capitalRisk.dailyMaxLossValue = 2; // ₹2,000
    config.capitalRisk.weeklyMaxLossMode = 'PERCENTAGE';
    config.capitalRisk.weeklyMaxLossValue = 6; // ₹6,000
    config.capitalRisk.weeklyMaxLossAmount = 6000;
    config.capitalRisk.monthlyMaxLossMode = 'PERCENTAGE';
    config.capitalRisk.monthlyMaxLossValue = 20; // ₹20,000
    config.capitalRisk.monthlyMaxLossAmount = 20000;

    // A: Daily breach only (daily -2000, weekly -2000, monthly -2000)
    const dailyOnly = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 110,
        stopLossPrice: 100, // ₹750 <= ₹1,000
        currentOpenPositionsCount: 0,
        tradesExecutedToday: 1,
        realizedPnlToday: -2000,
        weeklyRealizedPnl: -2000,
        monthlyRealizedPnl: -2000,
      },
      config
    );
    expect(dailyOnly.allowed).toBe(false);
    expect(dailyOnly.violations.map((v) => v.rule)).toEqual(['MAX_DAILY_LOSS']);

    // B: Next IST day resets daily P&L to 0, but weekly losses remain -6000 -> Weekly lock blocks!
    const weeklyOnlyAfterDailyReset = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 110,
        stopLossPrice: 100,
        currentOpenPositionsCount: 0,
        tradesExecutedToday: 0,
        realizedPnlToday: 0,
        weeklyRealizedPnl: -6000,
        monthlyRealizedPnl: -6000,
      },
      config
    );
    expect(weeklyOnlyAfterDailyReset.allowed).toBe(false);
    expect(weeklyOnlyAfterDailyReset.violations.map((v) => v.rule)).toEqual(['MAX_WEEKLY_LOSS']);

    // C: Next IST week resets weekly P&L to 0, but monthly losses remain -20000 -> Monthly lock blocks!
    const monthlyOnlyAfterWeekReset = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 110,
        stopLossPrice: 100,
        currentOpenPositionsCount: 0,
        tradesExecutedToday: 0,
        realizedPnlToday: 0,
        weeklyRealizedPnl: 0,
        monthlyRealizedPnl: -20000,
      },
      config
    );
    expect(monthlyOnlyAfterWeekReset.allowed).toBe(false);
    expect(monthlyOnlyAfterWeekReset.violations.map((v) => v.rule)).toEqual(['MAX_MONTHLY_LOSS']);
  });

  it('13. Enforces Risk per Trade vs Max Open Risk independently and computes remaining risk accurately', () => {
    const config = makeValidPlanConfig();
    config.capitalRisk.tradingCapital = 100000;
    config.capitalRisk.riskPerTradeMode = 'FIXED_AMOUNT';
    config.capitalRisk.riskPerTradeValue = 1500; // Single trade cap ₹1,500
    config.capitalRisk.maxTotalOpenRiskMode = 'FIXED_AMOUNT';
    config.capitalRisk.maxTotalOpenRiskValue = 3000; // Aggregate open risk cap ₹3,000
    config.capitalRisk.dailyMaxLossMode = 'FIXED_AMOUNT';
    config.capitalRisk.dailyMaxLossValue = 5000;

    // Single trade of ₹2,250 breaches MAX_RISK_PER_TRADE even though < Max Open Risk ₹3,000
    const singleBreach = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 130,
        stopLossPrice: 100, // ₹2,250
        currentOpenPositionsCount: 0,
        currentOpenRiskAmount: 0,
        tradesExecutedToday: 0,
        realizedPnlToday: 0,
      },
      config
    );
    expect(singleBreach.allowed).toBe(false);
    expect(singleBreach.violations.map((v) => v.rule)).toContain('MAX_RISK_PER_TRADE');
    expect(singleBreach.violations.map((v) => v.rule)).not.toContain('MAX_TOTAL_OPEN_RISK');

    // Existing 2 open positions (₹1,200 + ₹1,200 = ₹2,400 open risk) + new ₹1,200 trade -> ₹3,600 > ₹3,000
    const openAggregateBreach = engine.evaluateOrderWithPlan(
      {
        tradingMode: 'PAPER',
        tradeClassification: 'PRIMARY_SETUP',
        strategyType: 'OPTIONS_BUYING',
        symbol: 'NIFTY26DEC24500CE',
        exchange: 'NSE_FO',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 75,
        lotSize: 75,
        entryPrice: 116,
        stopLossPrice: 100, // ₹1,200 <= ₹1,500 per-trade cap
        currentOpenPositionsCount: 2,
        currentOpenRiskAmount: 2400,
        tradesExecutedToday: 2,
        realizedPnlToday: 0,
      },
      config
    );
    expect(openAggregateBreach.allowed).toBe(false);
    expect(openAggregateBreach.violations.map((v) => v.rule)).toContain('MAX_TOTAL_OPEN_RISK');
    expect(openAggregateBreach.violations.map((v) => v.rule)).not.toContain('MAX_RISK_PER_TRADE');

    // Remaining risk calculation: moving SL to breakeven+costs drops open risk to 0
    const noCosts = {
      brokeragePerOrder: 0,
      taxesAndChargesPct: 0,
      slippagePct: 0,
      includeCostsInRisk: false,
    };
    const posInitial = {
      isOpen: true,
      strategyType: 'OPTIONS_BUYING' as const,
      side: 'BUY' as const,
      quantity: 75,
      averagePrice: 120,
      stopLossPrice: 100, // remaining = 1500
      estimatedRiskAmount: 1500,
      estimatedCostsAmount: 0,
      spreadLegs: null,
    };
    const posTrailed = {
      ...posInitial,
      stopLossPrice: 125, // SL above entry -> 0 capital at risk
    };
    const posReducedQty = {
      ...posInitial,
      quantity: 25, // (120-100)*25 = 500
    };
    expect(calculateRemainingPositionRisk(posInitial, noCosts)).toBe(1500);
    expect(calculateRemainingPositionRisk(posTrailed, noCosts)).toBe(0);
    expect(calculateAggregateOpenRisk([posTrailed, posReducedQty], noCosts)).toBe(500);
  });

  it('14. Computes IST date, week (Mon-Sun), and month boundaries accurately across UTC rollovers', () => {
    // 2026-11-29T18:35:00Z = 2026-11-30 00:05 IST (Monday!)
    const monStartIst = getISTDateString(new Date('2026-11-29T18:35:00.000Z'));
    expect(monStartIst).toBe('2026-11-30');
    expect(getStartOfWeekIST(monStartIst)).toBe('2026-11-30');
    expect(getEndOfWeekIST(monStartIst)).toBe('2026-12-06');

    // 2026-11-30T18:35:00Z = 2026-12-01 00:05 IST (Dec 1 in IST, even though Nov 30 UTC)
    const dec1Ist = getISTDateString(new Date('2026-11-30T18:35:00.000Z'));
    expect(dec1Ist).toBe('2026-12-01');
    expect(getStartOfMonthIST(dec1Ist)).toBe('2026-12-01');
    expect(getEndOfMonthIST(dec1Ist)).toBe('2026-12-31');
    expect(getStartOfWeekIST(dec1Ist)).toBe('2026-11-30'); // Same week Mon Nov 30
  });

  it('11. Prevents Plan Switching from bypassing locks or existing open exposure', () => {
    const config = makeValidPlanConfig();
    const targetPlan: TradingPlan = {
      id: 'plan-2',
      userId: 'user-1',
      riskProfileId: null,
      planDate: '2026-11-27',
      title: 'Tighter Plan',
      planType: 'DAILY',
      marketBias: 'NEUTRAL',
      instruments: [],
      rules: [],
      status: 'DRAFT',
      isActive: false,
      version: 1,
      config,
      notes: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Locked session cannot switch plans
    expect(() =>
      validatePlanActivationTransition(
        targetPlan,
        {
          realizedPnl: -16000,
          profitLockTriggered: false,
          dailyLossLocked: true,
          primaryRiskConsumed: 0,
          counterRiskConsumed: 0,
          experimentalRiskConsumed: 0,
        },
        0,
        0
      )
    ).toThrow(/Daily Loss Lock/i);

    // Open risk exceeding target plan's maxTotalOpenRisk (10000) cannot switch
    expect(() =>
      validatePlanActivationTransition(
        targetPlan,
        {
          realizedPnl: 0,
          profitLockTriggered: false,
          dailyLossLocked: false,
          primaryRiskConsumed: 5000,
          counterRiskConsumed: 0,
          experimentalRiskConsumed: 0,
        },
        1,
        12000
      )
    ).toThrow(/max total open risk/i);
  });
});

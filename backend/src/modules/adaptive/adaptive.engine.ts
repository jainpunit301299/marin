import crypto from 'crypto';
import type {
  AdaptiveEvaluateInput,
  AdaptiveRecommendation,
  AdaptiveRiskSettings,
  DailyRiskSnapshot,
  PerformanceBucket,
  PersonalPerformanceReport,
  PlanRiskBudgetSummary,
  SpreadLegInput,
  SpreadStrategyType,
  TargetSuggestion,
  TradeDecision,
  TradingCostsConfig,
  TradingPlan,
  TradingRiskProfile,
} from '../../shared';
import { riskEngine } from '../risk/risk.engine';
import {
  calculateBuyingTradeRisk,
  estimateTradingCosts,
  validateAndCalculateSpread,
} from '../risk/spread.calculator';

export const ADAPTIVE_ALGORITHM_VERSION = 'ptrm-adaptive-rr-v1.0.0';

const SPREAD_STRATEGIES: ReadonlySet<string> = new Set<SpreadStrategyType>([
  'BULL_CALL_SPREAD',
  'BEAR_CALL_SPREAD',
  'BULL_PUT_SPREAD',
  'BEAR_PUT_SPREAD',
]);

export interface AdaptiveEngineContext {
  input: AdaptiveEvaluateInput;
  settings: AdaptiveRiskSettings;
  activePlan: TradingPlan | null;
  fallbackProfile: TradingRiskProfile | null;
  snapshot: DailyRiskSnapshot;
  openPositionsCount: number;
  currentOpenRiskAmount: number;
  currentOpenUnrealizedPnl: number;
  weeklyRealizedPnl: number;
  monthlyRealizedPnl: number;
  cumulativeRealizedPnl: number;
  performance: PersonalPerformanceReport;
}

function computeSpreadBreakevens(
  strategyType: SpreadStrategyType,
  legs: SpreadLegInput[],
  netPremiumPerUnit: number
): number[] {
  const buyLeg = legs.find((l) => l.side === 'BUY');
  const sellLeg = legs.find((l) => l.side === 'SELL');
  if (!buyLeg || !sellLeg) return [];

  if (strategyType === 'BULL_CALL_SPREAD') {
    return [Number((buyLeg.strikePrice + netPremiumPerUnit).toFixed(2))];
  }
  if (strategyType === 'BEAR_CALL_SPREAD') {
    return [Number((sellLeg.strikePrice + netPremiumPerUnit).toFixed(2))];
  }
  if (strategyType === 'BULL_PUT_SPREAD') {
    return [Number((sellLeg.strikePrice - netPremiumPerUnit).toFixed(2))];
  }
  if (strategyType === 'BEAR_PUT_SPREAD') {
    return [Number((buyLeg.strikePrice - netPremiumPerUnit).toFixed(2))];
  }
  return [];
}

function selectRelevantPerformanceBucket(
  report: PersonalPerformanceReport,
  strategyType: string,
  classification: string,
  setupTag?: string | null
): PerformanceBucket {
  if (setupTag) {
    const setupBucket = report.bySetupTag.find(
      (b) => b.key.toLowerCase() === setupTag.trim().toLowerCase()
    );
    if (setupBucket && setupBucket.sampleSize > 0) {
      return setupBucket;
    }
  }
  const stratBucket = report.byStrategy.find((b) => b.key === strategyType);
  if (stratBucket && stratBucket.sampleSize > 0) {
    return stratBucket;
  }
  const classBucket = report.byClassification.find((b) => b.key === classification);
  if (classBucket && classBucket.sampleSize > 0) {
    return classBucket;
  }
  return report.overall;
}

export function computeAdaptiveRecommendation(ctx: AdaptiveEngineContext): AdaptiveRecommendation {
  const { input, settings, activePlan, fallbackProfile, snapshot, performance } = ctx;
  const riskMode = input.riskModeOverride ?? settings.riskMode;
  const reasons: string[] = [];
  const warnings: string[] = [];

  const planConfig = activePlan?.config ?? null;
  const costs: TradingCostsConfig = planConfig?.capitalRisk.costs ?? {
    brokeragePerOrder: 0,
    taxesAndChargesPct: 0,
    slippagePct: 0,
    includeCostsInRisk: false,
  };

  // 1. Run authoritative backend Risk Engine check on the user's proposed order
  const evalInput = {
    tradingMode: input.tradingMode,
    tradeClassification: input.tradeClassification,
    strategyType: input.strategyType,
    symbol: input.symbol,
    exchange: input.exchange,
    instrumentType: input.instrumentType,
    side: input.side,
    quantity: input.quantity,
    lotSize: input.lotSize,
    entryPrice: input.entryPrice,
    stopLossPrice: input.stopLossPrice ?? undefined,
    spreadLegs: input.spreadLegs,
    currentOpenPositionsCount: ctx.openPositionsCount,
    currentOpenRiskAmount: ctx.currentOpenRiskAmount,
    currentOpenUnrealizedPnl: ctx.currentOpenUnrealizedPnl,
    tradesExecutedToday: snapshot.tradesCount,
    counterTradesExecutedToday: snapshot.counterTradesCount,
    consecutiveLosses: snapshot.consecutiveLosses,
    lastLossAt: snapshot.lastLossAt,
    cooldownUntil: snapshot.cooldownUntil,
    realizedPnlToday: snapshot.realizedPnl,
    cumulativeRealizedPnl: ctx.cumulativeRealizedPnl,
    peakRealizedPnlToday: snapshot.peakRealizedPnl,
    weeklyRealizedPnl: ctx.weeklyRealizedPnl,
    monthlyRealizedPnl: ctx.monthlyRealizedPnl,
    primaryRiskConsumed: snapshot.primaryRiskConsumed,
    counterRiskConsumed: snapshot.counterRiskConsumed,
    experimentalRiskConsumed: snapshot.experimentalRiskConsumed,
    stepwiseLockedFloor: snapshot.stepwiseLockedFloor,
    profitLockTriggered: snapshot.profitLockTriggered,
    dailyLossLocked: snapshot.dailyLossLocked,
  };

  const hardGateEvaluation = planConfig
    ? riskEngine.evaluateOrderWithPlan(evalInput, planConfig)
    : riskEngine.evaluateOrder(evalInput, fallbackProfile);

  // 2. Compute remaining budgets from plan or fallback profile
  let budget: PlanRiskBudgetSummary | null = null;
  let hardMaxRiskPerTrade = 0;
  let remainingDailyRiskBudget: number | null = null;
  let remainingClassificationBudget: number | null = null;
  let remainingOpenRiskCapacity: number | null = null;

  if (planConfig) {
    budget = riskEngine.computePlanBudgetSummary(
      planConfig,
      snapshot,
      ctx.currentOpenRiskAmount,
      ctx.cumulativeRealizedPnl
    );
    hardMaxRiskPerTrade = budget.maxRiskPerTradeAmount;
    if (
      input.tradeClassification !== 'PRIMARY_SETUP' &&
      planConfig.counterDirectionalGuard.enabled &&
      planConfig.counterDirectionalGuard.maxRiskPerCounterTradeValue !== null
    ) {
      const counterCap = riskEngine.resolveValue(
        planConfig.counterDirectionalGuard.maxRiskPerCounterTradeMode,
        planConfig.counterDirectionalGuard.maxRiskPerCounterTradeValue,
        budget.effectiveCapital
      );
      hardMaxRiskPerTrade = Math.min(hardMaxRiskPerTrade, counterCap);
    }

    const totalConsumedToday =
      snapshot.primaryRiskConsumed +
      snapshot.counterRiskConsumed +
      snapshot.experimentalRiskConsumed;
    const effectiveLossUsed = Math.max(0, -snapshot.realizedPnl);
    remainingDailyRiskBudget = Math.max(
      0,
      Number((budget.dailyLossBudget - Math.max(totalConsumedToday, effectiveLossUsed)).toFixed(2))
    );
    remainingClassificationBudget =
      input.tradeClassification === 'PRIMARY_SETUP'
        ? budget.primaryAvailableRisk
        : budget.exploratoryAvailableRisk;
    remainingOpenRiskCapacity = Math.max(
      0,
      Number((budget.maxTotalOpenRiskAmount - budget.currentOpenRisk).toFixed(2))
    );
  } else if (fallbackProfile) {
    const cap = fallbackProfile.capitalAllocated ?? 0;
    hardMaxRiskPerTrade =
      cap > 0 && fallbackProfile.maxRiskPerTradePct !== null
        ? Number(((cap * fallbackProfile.maxRiskPerTradePct) / 100).toFixed(2))
        : 0;
    const dailyCap = riskEngine.resolveDailyLossLimit(fallbackProfile);
    if (dailyCap !== null) {
      remainingDailyRiskBudget = Math.max(
        0,
        Number((dailyCap - Math.max(0, -snapshot.realizedPnl)).toFixed(2))
      );
    }
  }

  // 3. Determine base risk mode multiplier (never exceeds 1.0x of hard plan cap)
  let baseMultiplier = settings.scalingRules.balancedMultiplier;
  if (riskMode === 'CONSERVATIVE') {
    baseMultiplier = settings.scalingRules.conservativeMultiplier;
  } else if (riskMode === 'AGGRESSIVE') {
    baseMultiplier = settings.scalingRules.aggressiveMaxMultiplier;
  } else if (riskMode === 'CUSTOM') {
    baseMultiplier = Math.min(1.0, settings.customRiskMultiplier);
    if (settings.customRiskMultiplier > 1.0) {
      warnings.push(
        'Custom risk multiplier clamped to 1.0x to preserve hard Trading Plan risk caps.'
      );
    }
  }

  // 4. Performance reliability, expectancy, drawdown & streak adjustments
  const perfBucket = selectRelevantPerformanceBucket(
    performance,
    input.strategyType,
    input.tradeClassification,
    input.setupTag
  );

  let effectiveMultiplier = baseMultiplier;

  if (
    perfBucket.reliability === 'INSUFFICIENT_SAMPLE' ||
    perfBucket.reliability === 'LOW_CONFIDENCE'
  ) {
    effectiveMultiplier = Math.min(
      effectiveMultiplier,
      settings.scalingRules.lowSampleCapMultiplier
    );
    warnings.push(
      perfBucket.reliabilityWarning ??
        `Insufficient closed-trade sample (${perfBucket.sampleSize}); risk scaled conservatively.`
    );
  } else if (perfBucket.realizedExpectancy !== null && perfBucket.realizedExpectancy < 0) {
    effectiveMultiplier = Math.min(
      effectiveMultiplier,
      settings.scalingRules.negativeExpectancyCapMultiplier
    );
    reasons.push(
      `Historical strategy/setup expectancy is negative (₹${perfBucket.realizedExpectancy}/trade over ${perfBucket.sampleSize} trades).`
    );
  }

  if (snapshot.consecutiveLosses > 0) {
    const streakReduction =
      1 - (snapshot.consecutiveLosses * settings.scalingRules.streakPenaltyPerLossPct) / 100;
    const clampedStreakFactor = Math.max(0.25, streakReduction);
    effectiveMultiplier *= clampedStreakFactor;
    warnings.push(
      `Active losing streak (${snapshot.consecutiveLosses}): sizing scaled by ${(clampedStreakFactor * 100).toFixed(0)}%.`
    );
  }

  if (budget && budget.dailyLossBudget > 0 && snapshot.realizedPnl < 0) {
    const drawdownUsedPct = (Math.abs(snapshot.realizedPnl) / budget.dailyLossBudget) * 100;
    if (drawdownUsedPct >= settings.reduceSizeDrawdownPct) {
      const ddScale = Math.max(0.25, 1 - drawdownUsedPct / 100);
      effectiveMultiplier *= ddScale;
      warnings.push(
        `Daily drawdown at ${drawdownUsedPct.toFixed(1)}% of daily budget (>= ${settings.reduceSizeDrawdownPct}% threshold); risk reduced.`
      );
    }
  }

  // Clamp suggestedRiskAmount strictly by hard caps and remaining budgets
  const ceilingCandidates: number[] = [];
  if (hardMaxRiskPerTrade > 0) ceilingCandidates.push(hardMaxRiskPerTrade);
  if (remainingDailyRiskBudget !== null) ceilingCandidates.push(remainingDailyRiskBudget);
  if (remainingClassificationBudget !== null) ceilingCandidates.push(remainingClassificationBudget);
  if (remainingOpenRiskCapacity !== null) ceilingCandidates.push(remainingOpenRiskCapacity);

  const hardCeiling = ceilingCandidates.length > 0 ? Math.min(...ceilingCandidates) : 0;
  const adaptiveTargetRisk =
    hardMaxRiskPerTrade > 0
      ? Number((hardMaxRiskPerTrade * effectiveMultiplier).toFixed(2))
      : hardCeiling;
  const suggestedRiskAmount = Math.max(0, Number(Math.min(adaptiveTargetRisk, hardCeiling).toFixed(2)));

  // 5. Calculate per-unit risk, costs, lots, RR, and targets
  const isSpread = SPREAD_STRATEGIES.has(input.strategyType);
  const lotSize = Math.max(1, input.lotSize);
  const userQuantity = input.quantity;
  const userLots = Math.max(1, Math.floor(userQuantity / lotSize));

  let riskPerUnit = 0;
  let userEnteredRiskAmount = 0;
  let estimatedCosts = 0;
  let suggestedLots = 0;
  let suggestedQuantity = 0;
  let potentialGrossProfit: number | null = null;
  let potentialNetProfit: number | null = null;
  let potentialNetLoss = 0;
  let proposedRrAfterCosts: number | null = null;
  let spreadBreakevens: number[] = [];
  const suggestedTargets: TargetSuggestion[] = [];
  let targetMethodologyLabel: AdaptiveRecommendation['targetMethodologyLabel'] =
    'MATHEMATICAL_SUGGESTION';

  // Minimum required RR adjusts slightly upward if costs exist or historical win rate is low
  let minimumRequiredRr = settings.minRequiredRrDefault;
  if (
    perfBucket.reliability === 'ESTABLISHED' &&
    perfBucket.winRatePct !== null &&
    perfBucket.winRatePct < 45
  ) {
    const requiredForBreakeven = 100 / Math.max(10, perfBucket.winRatePct) - 1;
    minimumRequiredRr = Number(
      Math.max(minimumRequiredRr, requiredForBreakeven * 1.25).toFixed(2)
    );
  }

  if (isSpread) {
    targetMethodologyLabel = 'SPREAD_STRUCTURE';
    const legs = input.spreadLegs ?? [];
    const spreadCalc = validateAndCalculateSpread(
      input.strategyType as SpreadStrategyType,
      legs,
      costs
    );
    estimatedCosts = spreadCalc.estimatedCosts;
    userEnteredRiskAmount = spreadCalc.totalRiskWithCosts;
    potentialNetLoss = spreadCalc.totalRiskWithCosts;
    potentialGrossProfit = spreadCalc.maxProfit;
    potentialNetProfit = Number(Math.max(0, spreadCalc.maxProfit - estimatedCosts).toFixed(2));
    proposedRrAfterCosts =
      potentialNetLoss > 0
        ? Number((potentialNetProfit / potentialNetLoss).toFixed(2))
        : null;
    spreadBreakevens = computeSpreadBreakevens(
      input.strategyType as SpreadStrategyType,
      legs,
      spreadCalc.netPremiumPerUnit
    );

    const perUnitSpreadRisk = userQuantity > 0 ? userEnteredRiskAmount / userQuantity : 0;
    riskPerUnit = Number(perUnitSpreadRisk.toFixed(4));
    const perLotRisk = perUnitSpreadRisk * lotSize;
    suggestedLots = perLotRisk > 0 ? Math.floor(suggestedRiskAmount / perLotRisk) : 0;
    suggestedQuantity = suggestedLots * lotSize;
  } else {
    const buyingCalc = calculateBuyingTradeRisk(
      input.entryPrice,
      input.stopLossPrice,
      userQuantity,
      costs
    );
    estimatedCosts = buyingCalc.estimatedCosts;
    userEnteredRiskAmount = buyingCalc.totalRisk;
    potentialNetLoss = buyingCalc.totalRisk;

    riskPerUnit =
      input.stopLossPrice !== null && input.stopLossPrice !== undefined
        ? Number(Math.abs(input.entryPrice - input.stopLossPrice).toFixed(4))
        : input.entryPrice;

    const oneLotBuying = calculateBuyingTradeRisk(
      input.entryPrice,
      input.stopLossPrice,
      lotSize,
      costs
    );
    suggestedLots =
      oneLotBuying.totalRisk > 0 ? Math.floor(suggestedRiskAmount / oneLotBuying.totalRisk) : 0;
    suggestedQuantity = suggestedLots * lotSize;

    // Mathematical target levels (explicitly labeled as mathematical suggestions, not market-derived)
    const dir = input.side === 'BUY' ? 1 : -1;
    const costPerUnit = userQuantity > 0 ? estimatedCosts / userQuantity : 0;
    const rrMultiples = Array.from(
      new Set([minimumRequiredRr, 1.5, 2.0, 2.5].map((r) => Number(r.toFixed(2))))
    ).sort((a, b) => a - b);

    for (const rr of rrMultiples) {
      const targetPx = Number(
        Math.max(0.05, input.entryPrice + dir * (rr * riskPerUnit + costPerUnit)).toFixed(2)
      );
      suggestedTargets.push({
        label: `${rr}R Net Mathematical Target`,
        price: targetPx,
        rrMultiple: rr,
        isMathematicalSuggestion: true,
      });
    }

    const effectiveTarget = input.targetPrice ?? suggestedTargets[0]?.price ?? null;
    if (effectiveTarget !== null) {
      const grossMove = dir * (effectiveTarget - input.entryPrice);
      potentialGrossProfit = Number((grossMove * userQuantity).toFixed(2));
      potentialNetProfit = Number((potentialGrossProfit - estimatedCosts).toFixed(2));
      proposedRrAfterCosts =
        potentialNetLoss > 0
          ? Number((potentialNetProfit / potentialNetLoss).toFixed(2))
          : null;
    }
  }

  const suggestedTargetPrice =
    isSpread ? null : (suggestedTargets.find((t) => t.rrMultiple >= minimumRequiredRr)?.price ?? suggestedTargets[0]?.price ?? null);

  const breakevenWinRatePct =
    proposedRrAfterCosts !== null && proposedRrAfterCosts > 0
      ? Number((100 / (1 + proposedRrAfterCosts)).toFixed(1))
      : null;

  // 6. Authoritative Trade Decision Gate
  let decision: TradeDecision = 'ACCEPT';

  const nonSizeViolations = hardGateEvaluation.violations.filter(
    (v) =>
      v.rule !== 'MAX_RISK_PER_TRADE' &&
      v.rule !== 'MAX_TOTAL_OPEN_RISK' &&
      v.rule !== 'PRIMARY_RESERVE_EXHAUSTED' &&
      v.rule !== 'EXPLORATORY_BUDGET_EXHAUSTED' &&
      v.rule !== 'MAX_COUNTER_TRADE_RISK'
  );

  if (nonSizeViolations.length > 0) {
    decision = 'REJECT';
    for (const v of nonSizeViolations) {
      reasons.push(`[${v.rule}] ${v.message}`);
    }
  } else if (hardCeiling <= 0 || hardGateEvaluation.violations.length > 0 && suggestedLots === 0) {
    decision = 'REJECT';
    for (const v of hardGateEvaluation.violations) {
      reasons.push(`[${v.rule}] ${v.message}`);
    }
    if (suggestedLots === 0) {
      reasons.push('Remaining risk budget cannot accommodate even 1 lot at the proposed stop-loss.');
    }
  } else if (
    !isSpread &&
    (input.stopLossPrice === null || input.stopLossPrice === undefined)
  ) {
    decision = 'WAIT_MODIFY_SETUP';
    reasons.push('No stop-loss specified; define an explicit stop-loss to validate risk and RR.');
  } else if (
    proposedRrAfterCosts !== null &&
    proposedRrAfterCosts < minimumRequiredRr
  ) {
    decision = 'WAIT_MODIFY_SETUP';
    reasons.push(
      `Proposed RR after costs (${proposedRrAfterCosts}:1) is below minimum required RR (${minimumRequiredRr}:1).`
    );
  } else if (
    perfBucket.reliability === 'ESTABLISHED' &&
    perfBucket.realizedExpectancy !== null &&
    perfBucket.realizedExpectancy < 0 &&
    riskMode === 'CONSERVATIVE'
  ) {
    decision = 'WAIT_MODIFY_SETUP';
    reasons.push(
      'Conservative mode paused setup: established historical expectancy for this strategy is negative.'
    );
  } else if (suggestedQuantity < userQuantity && suggestedLots >= 1) {
    decision = 'REDUCE_POSITION_SIZE';
    if (hardGateEvaluation.violations.length > 0) {
      for (const v of hardGateEvaluation.violations) {
        reasons.push(`[${v.rule}] ${v.message}`);
      }
    }
    reasons.push(
      `Reduce size from ${userQuantity} (${userLots} lot(s)) to ${suggestedQuantity} (${suggestedLots} lot(s)) to stay within adaptive & plan risk limits (₹${suggestedRiskAmount}).`
    );
  } else if (suggestedLots === 0) {
    decision = 'WAIT_MODIFY_SETUP';
    reasons.push(
      `1 lot risk exceeds suggested adaptive risk budget (₹${suggestedRiskAmount}). Tighten stop-loss or wait.`
    );
  } else {
    decision = 'ACCEPT';
    reasons.push(
      `Trade fits within ${riskMode} adaptive risk cap (₹${suggestedRiskAmount}) and satisfies all Trading Plan risk gates.`
    );
  }

  return {
    recommendationId: crypto.randomUUID(),
    algorithmVersion: ADAPTIVE_ALGORITHM_VERSION,
    decision,
    riskMode,
    reasons,
    warnings,
    entryPrice: input.entryPrice,
    stopLossPrice: input.stopLossPrice ?? null,
    userTargetPrice: input.targetPrice ?? null,
    riskPerUnit,
    suggestedRiskAmount,
    userEnteredRiskAmount,
    suggestedQuantity,
    suggestedLots,
    userQuantity,
    userLots,
    lotSize,
    suggestedTargetPrice,
    suggestedTargets,
    targetMethodologyLabel,
    minimumRequiredRr,
    proposedRrAfterCosts,
    breakevenWinRatePct,
    potentialGrossProfit,
    potentialNetProfit,
    potentialNetLoss,
    estimatedCosts,
    spreadBreakevens,
    historicalSetupWinRatePct: perfBucket.winRatePct,
    historicalSetupSampleSize: perfBucket.sampleSize,
    historicalStrategyExpectancy: perfBucket.realizedExpectancy,
    dataReliability: perfBucket.reliability,
    remainingDailyRiskBudget,
    remainingClassificationBudget,
    remainingOpenRiskCapacity,
    riskProfileUsed: activePlan?.title ?? fallbackProfile?.profileName ?? 'Unconfigured',
    hardGateEvaluation,
    generatedAt: new Date().toISOString(),
  };
}

import type {
  DailyRiskSnapshot,
  PlanRiskBudgetSummary,
  ProfitProtectionEvaluation,
  ProfitProtectionPlanConfig,
  RiskEvaluationInput,
  RiskEvaluationResult,
  RiskViolation,
  SpreadStrategyType,
  TradingPlanConfig,
  TradingRiskProfile,
} from '../../shared';
import { getISTHHMM } from '../../utils/ist';
import {
  calculateBuyingTradeRisk,
  validateAndCalculateSpread,
} from './spread.calculator';

const SPREAD_STRATEGIES: ReadonlySet<string> = new Set<SpreadStrategyType>([
  'BULL_CALL_SPREAD',
  'BEAR_CALL_SPREAD',
  'BULL_PUT_SPREAD',
  'BEAR_PUT_SPREAD',
]);

export interface IRiskEngine {
  evaluateOrder(
    input: RiskEvaluationInput,
    profile: TradingRiskProfile | null
  ): RiskEvaluationResult;
  evaluateOrderWithPlan(
    input: RiskEvaluationInput,
    planConfig: TradingPlanConfig
  ): RiskEvaluationResult;
  evaluateProfitProtection(
    profile: TradingRiskProfile | null,
    realizedPnlToday: number,
    peakRealizedPnlToday: number
  ): ProfitProtectionEvaluation;
  evaluatePlanProfitProtection(
    config: ProfitProtectionPlanConfig,
    effectiveCapital: number,
    realizedPnlToday: number,
    peakRealizedPnlToday: number,
    persistedStepwiseFloor?: number | null
  ): ProfitProtectionEvaluation;
  computePlanBudgetSummary(
    config: TradingPlanConfig,
    snapshot: Partial<DailyRiskSnapshot>,
    currentOpenRisk: number,
    cumulativeRealizedPnl?: number
  ): PlanRiskBudgetSummary;
}

export class DynamicRiskEngine implements IRiskEngine {
  resolveEffectiveCapital(config: TradingPlanConfig, cumulativeRealizedPnl = 0): number {
    const base = config.capitalRisk.tradingCapital;
    if (config.capitalRisk.capitalMode === 'COMPOUNDING') {
      return Math.max(0, Number((base + cumulativeRealizedPnl).toFixed(2)));
    }
    return base;
  }

  resolveValue(
    mode: 'FIXED_AMOUNT' | 'PERCENTAGE',
    value: number,
    referenceAmount: number
  ): number {
    if (mode === 'PERCENTAGE') {
      return Number(((referenceAmount * value) / 100).toFixed(2));
    }
    return Number(value.toFixed(2));
  }

  resolvePeriodLossLimit(
    mode: 'FIXED_AMOUNT' | 'PERCENTAGE' | undefined,
    value: number | null | undefined,
    legacyAmount: number | null | undefined,
    effectiveCapital: number
  ): number | null {
    if (value !== null && value !== undefined) {
      return this.resolveValue(mode ?? 'FIXED_AMOUNT', value, effectiveCapital);
    }
    if (legacyAmount !== null && legacyAmount !== undefined) {
      return Number(legacyAmount.toFixed(2));
    }
    return null;
  }

  computePlanBudgetSummary(
    config: TradingPlanConfig,
    snapshot: Partial<DailyRiskSnapshot>,
    currentOpenRisk: number,
    cumulativeRealizedPnl = 0
  ): PlanRiskBudgetSummary {
    const effectiveCapital = this.resolveEffectiveCapital(config, cumulativeRealizedPnl);
    const dailyLossBudget = this.resolveValue(
      config.capitalRisk.dailyMaxLossMode,
      config.capitalRisk.dailyMaxLossValue,
      effectiveCapital
    );
    const weeklyLossBudget = this.resolvePeriodLossLimit(
      config.capitalRisk.weeklyMaxLossMode,
      config.capitalRisk.weeklyMaxLossValue,
      config.capitalRisk.weeklyMaxLossAmount,
      effectiveCapital
    );
    const monthlyLossBudget = this.resolvePeriodLossLimit(
      config.capitalRisk.monthlyMaxLossMode,
      config.capitalRisk.monthlyMaxLossValue,
      config.capitalRisk.monthlyMaxLossAmount,
      effectiveCapital
    );
    const maxRiskPerTradeAmount = this.resolveValue(
      config.capitalRisk.riskPerTradeMode,
      config.capitalRisk.riskPerTradeValue,
      effectiveCapital
    );
    const maxTotalOpenRiskAmount = this.resolveValue(
      config.capitalRisk.maxTotalOpenRiskMode,
      config.capitalRisk.maxTotalOpenRiskValue,
      effectiveCapital
    );

    const primaryConsumedRisk = Number(snapshot.primaryRiskConsumed ?? 0);
    const counterConsumedRisk = Number(snapshot.counterRiskConsumed ?? 0);
    const experimentalConsumedRisk = Number(snapshot.experimentalRiskConsumed ?? 0);

    if (!config.primaryReserve.enabled) {
      const remaining = Math.max(
        0,
        Number((dailyLossBudget - primaryConsumedRisk - counterConsumedRisk - experimentalConsumedRisk).toFixed(2))
      );
      return {
        effectiveCapital,
        dailyLossBudget,
        weeklyLossBudget,
        monthlyLossBudget,
        maxRiskPerTradeAmount,
        maxTotalOpenRiskAmount,
        primaryReservedBudget: dailyLossBudget,
        primaryConsumedRisk,
        primaryAvailableRisk: remaining,
        exploratoryBudget: dailyLossBudget,
        exploratoryConsumedRisk: counterConsumedRisk + experimentalConsumedRisk,
        exploratoryAvailableRisk: remaining,
        unallocatedBufferBudget: 0,
        currentOpenRisk: Number(currentOpenRisk.toFixed(2)),
      };
    }

    const scaleBase =
      config.primaryReserve.postLossBehavior === 'SCALE_DOWN_PROPORTIONALLY' &&
      (snapshot.realizedPnl ?? 0) < 0
        ? Math.max(0, dailyLossBudget + (snapshot.realizedPnl ?? 0))
        : dailyLossBudget;

    const primaryReservedBudget = Number(
      ((scaleBase * config.primaryReserve.reservedPctOfDailyBudget) / 100).toFixed(2)
    );
    const reserveExploratoryBudget = Number(
      ((scaleBase * config.primaryReserve.exploratoryPctOfDailyBudget) / 100).toFixed(2)
    );
    const unallocatedBufferBudget = Number(
      ((scaleBase * config.primaryReserve.unallocatedBufferPct) / 100).toFixed(2)
    );

    const cd = config.counterDirectionalGuard;
    let exploratoryBudget = reserveExploratoryBudget;
    if (cd.enabled && cd.counterRiskBudgetValue !== null) {
      const configuredCounterBudget =
        cd.counterRiskBudgetMode === 'PERCENTAGE_OF_DAILY'
          ? (scaleBase * cd.counterRiskBudgetValue) / 100
          : cd.counterRiskBudgetValue;
      exploratoryBudget = config.primaryReserve.protectPrimaryReserve
        ? Math.min(reserveExploratoryBudget, configuredCounterBudget)
        : configuredCounterBudget;
    }

    const exploratoryConsumedRisk = Number(
      (counterConsumedRisk + experimentalConsumedRisk).toFixed(2)
    );

    const primaryAvailableRisk = Math.max(
      0,
      Number((primaryReservedBudget - primaryConsumedRisk).toFixed(2))
    );
    const exploratoryAvailableRisk = Math.max(
      0,
      Number((exploratoryBudget - exploratoryConsumedRisk).toFixed(2))
    );

    return {
      effectiveCapital,
      dailyLossBudget,
      weeklyLossBudget,
      monthlyLossBudget,
      maxRiskPerTradeAmount,
      maxTotalOpenRiskAmount,
      primaryReservedBudget,
      primaryConsumedRisk,
      primaryAvailableRisk,
      exploratoryBudget: Number(exploratoryBudget.toFixed(2)),
      exploratoryConsumedRisk,
      exploratoryAvailableRisk,
      unallocatedBufferBudget,
      currentOpenRisk: Number(currentOpenRisk.toFixed(2)),
    };
  }

  evaluateOrderWithPlan(
    input: RiskEvaluationInput,
    config: TradingPlanConfig
  ): RiskEvaluationResult {
    const violations: RiskViolation[] = [];
    const warnings: string[] = [];
    const nowIso = input.evaluatedAtIso ?? new Date().toISOString();

    if (input.tradingMode !== 'PAPER') {
      violations.push({
        rule: 'PHASE_PAPER_ONLY',
        message: 'LIVE trading execution is disabled. Only PAPER mode is permitted.',
        limitValue: 'PAPER',
        actualValue: input.tradingMode,
      });
    }

    // Session window check
    if (config.capitalRisk.session.enforceSessionWindow) {
      const currentHHMM = getISTHHMM(nowIso);
      if (
        currentHHMM < config.capitalRisk.session.startTime ||
        currentHHMM > config.capitalRisk.session.endTime
      ) {
        violations.push({
          rule: 'SESSION_WINDOW_CLOSED',
          message: `Order outside configured trading session (${config.capitalRisk.session.startTime}–${config.capitalRisk.session.endTime} IST).`,
          limitValue: `${config.capitalRisk.session.startTime}-${config.capitalRisk.session.endTime}`,
          actualValue: currentHHMM,
        });
      }
    }

    // Lockouts (independent daily / weekly / monthly / profit-protection locks; strictest remains enforced)
    if (input.dailyLossLocked) {
      violations.push({
        rule: 'DAILY_LOSS_LOCKED',
        message: 'Trading is locked for today due to daily loss limit breach.',
      });
    }
    if (input.weeklyLossLocked) {
      violations.push({
        rule: 'WEEKLY_LOSS_LOCKED',
        message: 'Trading is locked for this IST week due to weekly loss limit breach.',
      });
    }
    if (input.monthlyLossLocked) {
      violations.push({
        rule: 'MONTHLY_LOSS_LOCKED',
        message: 'Trading is locked for this IST month due to monthly loss limit breach.',
      });
    }
    if (input.profitLockTriggered) {
      violations.push({
        rule: 'PROFIT_PROTECTION_LOCKED',
        message: 'Trading is locked for today because Profit Protection lock was triggered.',
      });
    }

    // Cooldown check after loss
    if (input.cooldownUntil && new Date(nowIso).getTime() < new Date(input.cooldownUntil).getTime()) {
      violations.push({
        rule: 'POST_LOSS_COOLDOWN',
        message: `Cooldown active until ${input.cooldownUntil}.`,
        limitValue: input.cooldownUntil,
        actualValue: nowIso,
      });
    }

    // Trading Mode & Naked Short Protection
    const strategyType = input.strategyType ?? 'OPTIONS_BUYING';
    const isSpread = SPREAD_STRATEGIES.has(strategyType);

    if (
      !isSpread &&
      input.side === 'SELL' &&
      (input.instrumentType === 'CE' || input.instrumentType === 'PE')
    ) {
      violations.push({
        rule: 'NAKED_SHORT_OPTIONS_FORBIDDEN',
        message:
          'Naked short options are strictly forbidden. Use a defined-risk spread template instead.',
      });
    }

    if (config.tradingModes.allowedMode === 'OPTIONS_BUYING' && isSpread) {
      violations.push({
        rule: 'TRADING_MODE_RESTRICTION',
        message: 'Active plan only permits OPTIONS_BUYING; spread strategies are disabled.',
        limitValue: config.tradingModes.allowedMode,
        actualValue: strategyType,
      });
    }
    if (
      config.tradingModes.allowedMode === 'DEFINED_RISK_SELLING' &&
      strategyType === 'OPTIONS_BUYING'
    ) {
      violations.push({
        rule: 'TRADING_MODE_RESTRICTION',
        message: 'Active plan only permits DEFINED_RISK_SELLING spreads.',
        limitValue: config.tradingModes.allowedMode,
        actualValue: strategyType,
      });
    }

    // Calculate risk & costs
    let estimatedRiskAmount = 0;
    let estimatedCostsAmount = 0;

    if (isSpread) {
      const template = config.tradingModes.spreadTemplates.find(
        (t) => t.templateType === strategyType
      );
      if (template && !template.enabled) {
        violations.push({
          rule: 'SPREAD_TEMPLATE_DISABLED',
          message: `Spread template ${strategyType} is disabled in the active plan.`,
        });
      }

      const spreadResult = validateAndCalculateSpread(
        strategyType as SpreadStrategyType,
        input.spreadLegs ?? [],
        config.capitalRisk.costs
      );
      if (!spreadResult.valid) {
        for (const err of spreadResult.errors) {
          violations.push({ rule: 'INVALID_DEFINED_RISK_SPREAD', message: err });
        }
      }
      estimatedRiskAmount = spreadResult.totalRiskWithCosts;
      estimatedCostsAmount = spreadResult.estimatedCosts;

      if (
        template?.minRewardToRiskRatio !== null &&
        template?.minRewardToRiskRatio !== undefined &&
        spreadResult.rewardToRiskRatio !== null &&
        spreadResult.rewardToRiskRatio < template.minRewardToRiskRatio
      ) {
        violations.push({
          rule: 'SPREAD_MIN_RR_NOT_MET',
          message: `Spread Reward:Risk (${spreadResult.rewardToRiskRatio}) is below template minimum (${template.minRewardToRiskRatio}).`,
          limitValue: template.minRewardToRiskRatio,
          actualValue: spreadResult.rewardToRiskRatio,
        });
      }
      if (
        template?.maxRiskPerSpreadAmount !== null &&
        template?.maxRiskPerSpreadAmount !== undefined &&
        estimatedRiskAmount > template.maxRiskPerSpreadAmount
      ) {
        violations.push({
          rule: 'SPREAD_MAX_RISK_EXCEEDED',
          message: `Spread risk (₹${estimatedRiskAmount}) exceeds template cap (₹${template.maxRiskPerSpreadAmount}).`,
          limitValue: template.maxRiskPerSpreadAmount,
          actualValue: estimatedRiskAmount,
        });
      }
    } else {
      const lotSize = input.lotSize ?? 1;
      if (input.quantity % lotSize !== 0) {
        violations.push({
          rule: 'INVALID_LOT_MULTIPLE',
          message: `Quantity (${input.quantity}) must be a multiple of lot size (${lotSize}).`,
          limitValue: lotSize,
          actualValue: input.quantity,
        });
      }

      const calc = calculateBuyingTradeRisk(
        input.entryPrice,
        input.stopLossPrice,
        input.quantity,
        config.capitalRisk.costs
      );
      estimatedRiskAmount = calc.totalRisk;
      estimatedCostsAmount = calc.estimatedCosts;

      if (input.stopLossPrice === undefined) {
        warnings.push(
          'No stop-loss specified; full option premium + costs counted toward trade risk.'
        );
      }
    }

    const budget = this.computePlanBudgetSummary(
      config,
      {
        realizedPnl: input.realizedPnlToday,
        primaryRiskConsumed: input.primaryRiskConsumed ?? 0,
        counterRiskConsumed: input.counterRiskConsumed ?? 0,
        experimentalRiskConsumed: input.experimentalRiskConsumed ?? 0,
      },
      input.currentOpenRiskAmount ?? 0,
      input.cumulativeRealizedPnl ?? 0
    );

    // Position & Trade count limits
    if (
      config.capitalRisk.maxOpenPositions !== null &&
      input.currentOpenPositionsCount >= config.capitalRisk.maxOpenPositions
    ) {
      violations.push({
        rule: 'MAX_OPEN_POSITIONS',
        message: 'Maximum configured open positions reached.',
        limitValue: config.capitalRisk.maxOpenPositions,
        actualValue: input.currentOpenPositionsCount,
      });
    }

    if (input.tradesExecutedToday >= config.capitalRisk.maxTradesPerDay) {
      violations.push({
        rule: 'MAX_TRADES_PER_DAY',
        message: 'Maximum daily trades limit reached.',
        limitValue: config.capitalRisk.maxTradesPerDay,
        actualValue: input.tradesExecutedToday,
      });
    }

    // Consecutive loss limits
    const consecutiveLosses = input.consecutiveLosses ?? 0;
    if (
      config.capitalRisk.maxConsecutiveLosses !== null &&
      consecutiveLosses >= config.capitalRisk.maxConsecutiveLosses
    ) {
      violations.push({
        rule: 'MAX_CONSECUTIVE_LOSSES',
        message: 'Maximum consecutive losses limit reached for this session.',
        limitValue: config.capitalRisk.maxConsecutiveLosses,
        actualValue: consecutiveLosses,
      });
    }

    // Independent Daily / Weekly / Monthly loss checks (period realized P&L + current open drawdown)
    const openDrawdown = Math.min(0, input.currentOpenUnrealizedPnl ?? 0);
    const effectiveDailyPnl = Number((input.realizedPnlToday + openDrawdown).toFixed(2));
    if (effectiveDailyPnl <= -budget.dailyLossBudget) {
      violations.push({
        rule: 'MAX_DAILY_LOSS',
        message: 'Daily maximum loss budget breached (realized + open drawdown).',
        limitValue: -budget.dailyLossBudget,
        actualValue: effectiveDailyPnl,
      });
    }

    const effectiveWeeklyPnl = Number(
      ((input.weeklyRealizedPnl ?? input.realizedPnlToday) + openDrawdown).toFixed(2)
    );
    if (budget.weeklyLossBudget !== null && effectiveWeeklyPnl <= -budget.weeklyLossBudget) {
      violations.push({
        rule: 'MAX_WEEKLY_LOSS',
        message: 'Weekly maximum loss limit breached (IST week realized + open drawdown).',
        limitValue: -budget.weeklyLossBudget,
        actualValue: effectiveWeeklyPnl,
      });
    }

    const effectiveMonthlyPnl = Number(
      ((input.monthlyRealizedPnl ?? input.realizedPnlToday) + openDrawdown).toFixed(2)
    );
    if (budget.monthlyLossBudget !== null && effectiveMonthlyPnl <= -budget.monthlyLossBudget) {
      violations.push({
        rule: 'MAX_MONTHLY_LOSS',
        message: 'Monthly maximum loss limit breached (IST month realized + open drawdown).',
        limitValue: -budget.monthlyLossBudget,
        actualValue: effectiveMonthlyPnl,
      });
    }

    // Per-trade risk & Total open risk
    if (estimatedRiskAmount > budget.maxRiskPerTradeAmount) {
      violations.push({
        rule: 'MAX_RISK_PER_TRADE',
        message: 'Estimated trade risk exceeds configured per-trade risk limit.',
        limitValue: budget.maxRiskPerTradeAmount,
        actualValue: estimatedRiskAmount,
      });
    }

    const projectedOpenRisk = Number((budget.currentOpenRisk + estimatedRiskAmount).toFixed(2));
    if (projectedOpenRisk > budget.maxTotalOpenRiskAmount) {
      violations.push({
        rule: 'MAX_TOTAL_OPEN_RISK',
        message: 'Projected total open risk exceeds plan maximum total open risk.',
        limitValue: budget.maxTotalOpenRiskAmount,
        actualValue: projectedOpenRisk,
      });
    }

    // Classification, Primary Setup Reserve & Counter-Directional Guard
    const classification = input.tradeClassification ?? 'PRIMARY_SETUP';
    const cd = config.counterDirectionalGuard;

    if (classification === 'COUNTER_DIRECTIONAL' && cd.enabled && !cd.allowCounterDirectional) {
      violations.push({
        rule: 'COUNTER_DIRECTIONAL_DISABLED',
        message: 'Counter-directional trades are disabled in the active Trading Plan.',
      });
    }

    if (classification === 'EXPERIMENTAL' && cd.enabled && !cd.allowExperimental) {
      violations.push({
        rule: 'EXPERIMENTAL_TRADES_DISABLED',
        message: 'Experimental trades are disabled in the active Trading Plan.',
      });
    }

    if (classification === 'PRIMARY_SETUP') {
      if (config.primaryReserve.enabled && estimatedRiskAmount > budget.primaryAvailableRisk) {
        violations.push({
          rule: 'PRIMARY_RESERVE_EXHAUSTED',
          message: 'Trade risk exceeds remaining Primary Setup Reserve budget.',
          limitValue: budget.primaryAvailableRisk,
          actualValue: estimatedRiskAmount,
        });
      }
    } else {
      // COUNTER_DIRECTIONAL or EXPERIMENTAL — must NOT consume Primary Setup Reserve
      if (config.primaryReserve.enabled && config.primaryReserve.protectPrimaryReserve) {
        if (estimatedRiskAmount > budget.exploratoryAvailableRisk) {
          violations.push({
            rule: 'EXPLORATORY_BUDGET_EXHAUSTED',
            message:
              'Exploratory/Counter-directional risk budget exhausted; Primary Setup Reserve is protected.',
            limitValue: budget.exploratoryAvailableRisk,
            actualValue: estimatedRiskAmount,
          });
        }
      }

      if (cd.enabled) {
        const pushGuardIssue = (rule: string, message: string, limitValue?: number | string, actualValue?: number | string) => {
          if (cd.enforcementMode === 'WARN') {
            warnings.push(`[${rule}] ${message}`);
          } else {
            violations.push({ rule, message, limitValue, actualValue });
          }
        };

        if (
          cd.blockCounterIfPrimaryReserveUntouched &&
          budget.primaryConsumedRisk === 0
        ) {
          pushGuardIssue(
            'PRIMARY_SETUP_FIRST_GUARD',
            'Counter/experimental trade blocked before any planned Primary Setup has been executed.'
          );
        }

        if (
          cd.maxCounterTradesPerDay !== null &&
          (input.counterTradesExecutedToday ?? 0) >= cd.maxCounterTradesPerDay
        ) {
          pushGuardIssue(
            'MAX_COUNTER_TRADES_PER_DAY',
            'Maximum counter-directional trades per day reached.',
            cd.maxCounterTradesPerDay,
            input.counterTradesExecutedToday ?? 0
          );
        }

        if (cd.maxRiskPerCounterTradeValue !== null) {
          const maxCounterRisk = this.resolveValue(
            cd.maxRiskPerCounterTradeMode,
            cd.maxRiskPerCounterTradeValue,
            budget.effectiveCapital
          );
          if (estimatedRiskAmount > maxCounterRisk) {
            pushGuardIssue(
              'MAX_COUNTER_TRADE_RISK',
              'Trade risk exceeds configured counter-directional per-trade risk cap.',
              maxCounterRisk,
              estimatedRiskAmount
            );
          }
        }

        if (
          cd.consecutiveLossThreshold !== null &&
          consecutiveLosses >= cd.consecutiveLossThreshold
        ) {
          if (cd.consecutiveLossAction === 'BLOCK_COUNTER_ONLY') {
            violations.push({
              rule: 'CONSECUTIVE_LOSS_COUNTER_BLOCKED',
              message: 'Counter-directional trades are locked after consecutive losses.',
              limitValue: cd.consecutiveLossThreshold,
              actualValue: consecutiveLosses,
            });
          } else if (cd.consecutiveLossAction === 'LOCK_SESSION') {
            violations.push({
              rule: 'CONSECUTIVE_LOSS_SESSION_LOCKED',
              message: 'Session locked after hitting consecutive loss threshold.',
              limitValue: cd.consecutiveLossThreshold,
              actualValue: consecutiveLosses,
            });
          } else if (cd.consecutiveLossAction === 'WARN') {
            warnings.push('Consecutive loss threshold reached; exercise caution on impulse trades.');
          }
        }
      }
    }

    // Profit protection evaluation
    const ppEval = this.evaluatePlanProfitProtection(
      config.profitProtection,
      budget.effectiveCapital,
      input.realizedPnlToday,
      input.peakRealizedPnlToday ?? input.realizedPnlToday,
      input.stepwiseLockedFloor
    );
    if (ppEval.triggered) {
      violations.push({
        rule: 'PROFIT_PROTECTION_TRIGGERED',
        message: ppEval.reason || 'Profit protection floor breached.',
        limitValue: ppEval.effectiveFloorAmount ?? undefined,
        actualValue: input.realizedPnlToday,
      });
    }

    return {
      allowed: violations.length === 0,
      mode: input.tradingMode,
      estimatedRiskAmount,
      estimatedCostsAmount,
      violations,
      warnings,
      evaluatedAt: nowIso,
    };
  }

  evaluatePlanProfitProtection(
    config: ProfitProtectionPlanConfig,
    effectiveCapital: number,
    realizedPnlToday: number,
    peakRealizedPnlToday: number,
    persistedStepwiseFloor: number | null = null
  ): ProfitProtectionEvaluation {
    if (!config.enabled || config.activationThresholdValue === null) {
      return {
        enabled: config.enabled,
        triggerThresholdAmount: null,
        trailingFloorAmount: null,
        fixedFloorAmount: null,
        peakPctFloorAmount: null,
        stepwiseFloorAmount: persistedStepwiseFloor,
        effectiveFloorAmount: null,
        triggered: false,
        reason: null,
      };
    }

    const triggerThresholdAmount = this.resolveValue(
      config.activationThresholdMode,
      config.activationThresholdValue,
      effectiveCapital
    );

    const peakReached = peakRealizedPnlToday >= triggerThresholdAmount;
    if (!peakReached) {
      return {
        enabled: true,
        triggerThresholdAmount,
        trailingFloorAmount: null,
        fixedFloorAmount: config.fixedProfitFloor,
        peakPctFloorAmount: null,
        stepwiseFloorAmount: persistedStepwiseFloor,
        effectiveFloorAmount: null,
        triggered: false,
        reason: null,
      };
    }

    const floorCandidates: number[] = [];

    let trailingFloorAmount: number | null = null;
    if (config.trailingDrawdownValue !== null) {
      const giveback = this.resolveValue(
        config.trailingDrawdownMode,
        config.trailingDrawdownValue,
        effectiveCapital
      );
      trailingFloorAmount = Number((peakRealizedPnlToday - giveback).toFixed(2));
      floorCandidates.push(trailingFloorAmount);
    }

    let peakPctFloorAmount: number | null = null;
    if (config.peakProfitLockPct !== null) {
      peakPctFloorAmount = Number(
        ((peakRealizedPnlToday * config.peakProfitLockPct) / 100).toFixed(2)
      );
      floorCandidates.push(peakPctFloorAmount);
    }

    if (config.fixedProfitFloor !== null) {
      floorCandidates.push(config.fixedProfitFloor);
    }

    let stepwiseFloorAmount: number | null = persistedStepwiseFloor;
    for (const step of config.stepwiseLocks) {
      if (peakRealizedPnlToday >= step.triggerProfitAmount) {
        stepwiseFloorAmount =
          stepwiseFloorAmount === null
            ? step.lockedFloorAmount
            : Math.max(stepwiseFloorAmount, step.lockedFloorAmount);
      }
    }
    if (stepwiseFloorAmount !== null) {
      floorCandidates.push(stepwiseFloorAmount);
    }

    const effectiveFloorAmount =
      floorCandidates.length > 0 ? Math.max(...floorCandidates) : null;
    const triggered =
      effectiveFloorAmount !== null && realizedPnlToday <= effectiveFloorAmount;

    return {
      enabled: true,
      triggerThresholdAmount,
      trailingFloorAmount,
      fixedFloorAmount: config.fixedProfitFloor,
      peakPctFloorAmount,
      stepwiseFloorAmount,
      effectiveFloorAmount,
      triggered,
      reason: triggered
        ? `P&L (₹${realizedPnlToday.toFixed(2)}) hit or breached profit protection floor (₹${effectiveFloorAmount?.toFixed(2)}).`
        : null,
    };
  }

  // Legacy TradingRiskProfile evaluator kept for backward compatibility when no full TradingPlan is active
  evaluateOrder(
    input: RiskEvaluationInput,
    profile: TradingRiskProfile | null
  ): RiskEvaluationResult {
    const violations: RiskViolation[] = [];
    const warnings: string[] = [];

    if (input.tradingMode !== 'PAPER') {
      violations.push({
        rule: 'PHASE_PAPER_ONLY',
        message: 'LIVE trading execution is disabled. Only PAPER mode is permitted.',
        limitValue: 'PAPER',
        actualValue: input.tradingMode,
      });
    }

    if (!profile) {
      violations.push({
        rule: 'RISK_PROFILE_REQUIRED',
        message: 'An active Trading Plan or Risk Profile must be configured before evaluating trades.',
      });
      return {
        allowed: false,
        mode: input.tradingMode,
        estimatedRiskAmount: null,
        violations,
        warnings,
        evaluatedAt: new Date().toISOString(),
      };
    }

    if (profile.tradingMode !== 'PAPER') {
      violations.push({
        rule: 'PROFILE_PAPER_ONLY',
        message: 'Active risk profile must be in PAPER mode.',
        limitValue: 'PAPER',
        actualValue: profile.tradingMode,
      });
    }

    if (input.dailyLossLocked) {
      violations.push({
        rule: 'DAILY_LOSS_LOCKED',
        message: 'Trading is locked for today due to daily loss limit breach.',
      });
    }

    if (input.profitLockTriggered) {
      violations.push({
        rule: 'PROFIT_PROTECTION_LOCKED',
        message: 'Trading is locked for today because Profit Protection lock was triggered.',
      });
    }

    if (
      input.side === 'SELL' &&
      (input.instrumentType === 'CE' || input.instrumentType === 'PE')
    ) {
      violations.push({
        rule: 'NAKED_SHORT_OPTIONS_FORBIDDEN',
        message: 'Naked short options are strictly forbidden.',
      });
    }

    if (
      profile.maxOpenPositions !== null &&
      input.currentOpenPositionsCount >= profile.maxOpenPositions
    ) {
      violations.push({
        rule: 'MAX_OPEN_POSITIONS',
        message: 'Maximum configured open positions limit reached.',
        limitValue: profile.maxOpenPositions,
        actualValue: input.currentOpenPositionsCount,
      });
    }

    if (profile.maxTradesPerDay !== null && input.tradesExecutedToday >= profile.maxTradesPerDay) {
      violations.push({
        rule: 'MAX_TRADES_PER_DAY',
        message: 'Maximum configured daily trade count reached.',
        limitValue: profile.maxTradesPerDay,
        actualValue: input.tradesExecutedToday,
      });
    }

    const configuredDailyLossCap = this.resolveDailyLossLimit(profile);
    if (configuredDailyLossCap !== null && input.realizedPnlToday <= -configuredDailyLossCap) {
      violations.push({
        rule: 'MAX_DAILY_LOSS',
        message: 'Configured daily loss limit breached.',
        limitValue: -configuredDailyLossCap,
        actualValue: input.realizedPnlToday,
      });
    }

    const protection = this.evaluateProfitProtection(
      profile,
      input.realizedPnlToday,
      input.peakRealizedPnlToday ?? input.realizedPnlToday
    );
    if (protection.triggered) {
      violations.push({
        rule: 'PROFIT_PROTECTION_TRIGGERED',
        message: protection.reason || 'Profit protection trailing drawdown floor breached.',
        limitValue: protection.trailingFloorAmount ?? undefined,
        actualValue: input.realizedPnlToday,
      });
    }

    // If stop-loss is omitted on option BUY, count full premium at risk (no bypass!)
    const estimatedRiskAmount =
      input.stopLossPrice !== undefined
        ? Math.abs(input.entryPrice - input.stopLossPrice) * input.quantity
        : input.entryPrice * input.quantity;

    if (input.stopLossPrice === undefined) {
      warnings.push('No stop-loss provided; full option premium counted as trade risk.');
    }

    if (profile.capitalAllocated !== null && profile.maxRiskPerTradePct !== null) {
      const maxTradeRisk = (profile.capitalAllocated * profile.maxRiskPerTradePct) / 100;
      if (estimatedRiskAmount > maxTradeRisk) {
        violations.push({
          rule: 'MAX_RISK_PER_TRADE',
          message: 'Estimated trade risk exceeds configured per-trade risk limit.',
          limitValue: maxTradeRisk,
          actualValue: estimatedRiskAmount,
        });
      }
    }

    return {
      allowed: violations.length === 0,
      mode: input.tradingMode,
      estimatedRiskAmount,
      violations,
      warnings,
      evaluatedAt: new Date().toISOString(),
    };
  }

  evaluateProfitProtection(
    profile: TradingRiskProfile | null,
    realizedPnlToday: number,
    peakRealizedPnlToday: number
  ): ProfitProtectionEvaluation {
    if (
      !profile ||
      !profile.profitLockEnabled ||
      profile.capitalAllocated === null ||
      profile.capitalAllocated <= 0 ||
      profile.profitLockTriggerPct === null ||
      profile.trailingDrawdownPct === null
    ) {
      return {
        enabled: Boolean(profile?.profitLockEnabled),
        triggerThresholdAmount: null,
        trailingFloorAmount: null,
        triggered: false,
        reason: null,
      };
    }

    const triggerThresholdAmount =
      (profile.capitalAllocated * profile.profitLockTriggerPct) / 100;
    const peakReached = peakRealizedPnlToday >= triggerThresholdAmount;

    if (!peakReached) {
      return {
        enabled: true,
        triggerThresholdAmount,
        trailingFloorAmount: null,
        triggered: false,
        reason: null,
      };
    }

    const allowedGiveback = (profile.capitalAllocated * profile.trailingDrawdownPct) / 100;
    const trailingFloorAmount = peakRealizedPnlToday - allowedGiveback;
    const triggered = realizedPnlToday <= trailingFloorAmount;

    return {
      enabled: true,
      triggerThresholdAmount,
      trailingFloorAmount,
      triggered,
      reason: triggered
        ? `Realized P&L (${realizedPnlToday.toFixed(2)}) fell to or below trailing floor (${trailingFloorAmount.toFixed(2)}).`
        : null,
    };
  }

  resolveDailyLossLimit(profile: TradingRiskProfile): number | null {
    const candidates: number[] = [];
    if (profile.maxDailyLossAbs !== null && profile.maxDailyLossAbs > 0) {
      candidates.push(profile.maxDailyLossAbs);
    }
    if (
      profile.maxDailyLossPct !== null &&
      profile.maxDailyLossPct > 0 &&
      profile.capitalAllocated !== null &&
      profile.capitalAllocated > 0
    ) {
      candidates.push((profile.capitalAllocated * profile.maxDailyLossPct) / 100);
    }
    if (candidates.length === 0) return null;
    return Math.min(...candidates);
  }
}

export const riskEngine = new DynamicRiskEngine();

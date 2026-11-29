import { withTransaction } from '../../db/pool';
import { AppError, FeatureDisabledError, NotFoundError, ValidationError } from '../../utils/errors';
import { emitToUser } from '../../realtime/socket';
import {
  getISTDateString,
  getStartOfMonthIST,
  getStartOfWeekIST,
} from '../../utils/ist';
import { auditService } from '../audit/audit.service';
import { adaptiveRepo } from '../adaptive/adaptive.repo';
import { plansRepo } from '../plans/plans.repo';
import { riskEngine } from '../risk/risk.engine';
import {
  calculateAggregateOpenRisk,
  calculateRemainingPositionRisk,
} from '../risk/spread.calculator';
import { settingsRepo } from '../settings/settings.repo';
import { paperRepo } from './paper.repo';
import type {
  DashboardSummary,
  ExchangeSegment,
  OptionType,
  OrderSide,
  OrderType,
  RiskEvaluationResult,
  SpreadLegInput,
  StrategyType,
  TradeClassification,
} from '../../shared';

export interface PlacePaperOrderInput {
  tradingMode: 'PAPER' | 'LIVE';
  tradingPlanId?: string | null;
  adaptiveRecommendationId?: string | null;
  tradeClassification?: TradeClassification;
  strategyType?: StrategyType;
  exchange: ExchangeSegment;
  symbol: string;
  instrumentType: OptionType;
  strikePrice?: number | null;
  expiryDate?: string | null;
  side: OrderSide;
  orderType: OrderType;
  quantity: number;
  lotSize: number;
  executionPrice: number;
  stopLossPrice?: number | null;
  targetPrice?: number | null;
  spreadLegs?: SpreadLegInput[];
}

export const paperService = {
  async getRiskStatus(userId: string) {
    const today = getISTDateString();
    const weekStart = getStartOfWeekIST(today);
    const monthStart = getStartOfMonthIST(today);
    const [profile, activePlan, snapshot, positions, weeklyRealizedPnl, monthlyRealizedPnl, cumulativePnl] =
      await Promise.all([
        settingsRepo.findActiveByUser(userId),
        plansRepo.findActiveByUser(userId),
        paperRepo.getOrCreateDailySnapshot(userId, today),
        paperRepo.listPositions(userId),
        paperRepo.getPeriodRealizedPnl(userId, weekStart, today),
        paperRepo.getPeriodRealizedPnl(userId, monthStart, today),
        paperRepo.getCumulativeRealizedPnl(userId),
      ]);

    const openPositions = positions.filter((p) => p.isOpen);
    const openRisk = calculateAggregateOpenRisk(
      openPositions,
      activePlan?.config?.capitalRisk.costs
    );
    const openUnrealized = openPositions.reduce((acc, p) => acc + p.unrealizedPnl, 0);
    const openDrawdown = Math.min(0, openUnrealized);

    if (activePlan?.config) {
      const budgetSummary = riskEngine.computePlanBudgetSummary(
        activePlan.config,
        snapshot,
        openRisk,
        cumulativePnl
      );
      const profitProtection = riskEngine.evaluatePlanProfitProtection(
        activePlan.config.profitProtection,
        budgetSummary.effectiveCapital,
        snapshot.realizedPnl,
        snapshot.peakRealizedPnl,
        snapshot.stepwiseLockedFloor
      );
      const weeklyLossLocked =
        budgetSummary.weeklyLossBudget !== null &&
        weeklyRealizedPnl + openDrawdown <= -budgetSummary.weeklyLossBudget;
      const monthlyLossLocked =
        budgetSummary.monthlyLossBudget !== null &&
        monthlyRealizedPnl + openDrawdown <= -budgetSummary.monthlyLossBudget;

      return {
        profile,
        activePlan,
        budgetSummary,
        dailySnapshot: snapshot,
        openPositionsCount: openPositions.length,
        dailyLossCapAmount: budgetSummary.dailyLossBudget,
        weeklyLossCapAmount: budgetSummary.weeklyLossBudget,
        monthlyLossCapAmount: budgetSummary.monthlyLossBudget,
        weeklyRealizedPnl,
        monthlyRealizedPnl,
        weeklyLossLocked,
        monthlyLossLocked,
        profitProtection,
      };
    }

    const profitProtection = riskEngine.evaluateProfitProtection(
      profile,
      snapshot.realizedPnl,
      snapshot.peakRealizedPnl
    );
    const dailyLossCap = profile ? riskEngine.resolveDailyLossLimit(profile) : null;

    return {
      profile,
      activePlan: null,
      budgetSummary: null,
      dailySnapshot: snapshot,
      openPositionsCount: openPositions.length,
      dailyLossCapAmount: dailyLossCap,
      weeklyLossCapAmount: null,
      monthlyLossCapAmount: null,
      weeklyRealizedPnl,
      monthlyRealizedPnl,
      weeklyLossLocked: false,
      monthlyLossLocked: false,
      profitProtection,
    };
  },

  async evaluatePreTrade(userId: string, input: PlacePaperOrderInput): Promise<RiskEvaluationResult> {
    const today = getISTDateString();
    const weekStart = getStartOfWeekIST(today);
    const monthStart = getStartOfMonthIST(today);

    const [profile, activePlan, snapshot, positions, weeklyPnl, monthlyPnl, cumulativePnl] =
      await Promise.all([
        settingsRepo.findActiveByUser(userId),
        input.tradingPlanId
          ? plansRepo.findByIdAndUser(input.tradingPlanId, userId)
          : plansRepo.findActiveByUser(userId),
        paperRepo.getOrCreateDailySnapshot(userId, today),
        paperRepo.listPositions(userId),
        paperRepo.getPeriodRealizedPnl(userId, weekStart, today),
        paperRepo.getPeriodRealizedPnl(userId, monthStart, today),
        paperRepo.getCumulativeRealizedPnl(userId),
      ]);

    if (input.tradingPlanId && !activePlan) {
      throw new ValidationError('Referenced tradingPlanId does not belong to current user.');
    }

    const openPositions = positions.filter((p) => p.isOpen);
    const openRisk = calculateAggregateOpenRisk(
      openPositions,
      activePlan?.config?.capitalRisk.costs
    );
    const openUnrealized = openPositions.reduce((acc, p) => acc + p.unrealizedPnl, 0);

    const evalInput = {
      tradingMode: input.tradingMode,
      tradeClassification: input.tradeClassification ?? 'PRIMARY_SETUP',
      strategyType: input.strategyType ?? 'OPTIONS_BUYING',
      symbol: input.symbol,
      exchange: input.exchange,
      instrumentType: input.instrumentType,
      side: input.side,
      quantity: input.quantity,
      lotSize: input.lotSize,
      entryPrice: input.executionPrice,
      stopLossPrice: input.stopLossPrice ?? undefined,
      spreadLegs: input.spreadLegs,
      currentOpenPositionsCount: openPositions.length,
      currentOpenRiskAmount: openRisk,
      currentOpenUnrealizedPnl: openUnrealized,
      tradesExecutedToday: snapshot.tradesCount,
      counterTradesExecutedToday: snapshot.counterTradesCount,
      consecutiveLosses: snapshot.consecutiveLosses,
      lastLossAt: snapshot.lastLossAt,
      cooldownUntil: snapshot.cooldownUntil,
      realizedPnlToday: snapshot.realizedPnl,
      cumulativeRealizedPnl: cumulativePnl,
      peakRealizedPnlToday: snapshot.peakRealizedPnl,
      weeklyRealizedPnl: weeklyPnl,
      monthlyRealizedPnl: monthlyPnl,
      primaryRiskConsumed: snapshot.primaryRiskConsumed,
      counterRiskConsumed: snapshot.counterRiskConsumed,
      experimentalRiskConsumed: snapshot.experimentalRiskConsumed,
      stepwiseLockedFloor: snapshot.stepwiseLockedFloor,
      profitLockTriggered: snapshot.profitLockTriggered,
      dailyLossLocked: snapshot.dailyLossLocked,
    };

    if (activePlan?.config) {
      return riskEngine.evaluateOrderWithPlan(evalInput, activePlan.config);
    }
    return riskEngine.evaluateOrder(evalInput, profile);
  },

  async placePaperOrder(userId: string, input: PlacePaperOrderInput, ipAddress?: string) {
    if (input.tradingMode === 'LIVE') {
      await auditService.record({
        userId,
        actorType: 'USER',
        action: 'LIVE_ORDER_BLOCKED',
        resourceType: 'ORDER',
        severity: 'CRITICAL',
        metadata: { symbol: input.symbol },
        ipAddress,
      });
      throw new FeatureDisabledError('LIVE order execution is disabled. Paper mode only.');
    }

    const today = getISTDateString();
    const weekStart = getStartOfWeekIST(today);
    const monthStart = getStartOfMonthIST(today);

    const [profile, resolvedPlan, linkedRec] = await Promise.all([
      settingsRepo.findActiveByUser(userId),
      input.tradingPlanId
        ? plansRepo.findByIdAndUser(input.tradingPlanId, userId)
        : plansRepo.findActiveByUser(userId),
      input.adaptiveRecommendationId
        ? adaptiveRepo.findSnapshotByIdAndUser(input.adaptiveRecommendationId, userId)
        : Promise.resolve(null),
    ]);

    if (input.tradingPlanId && !resolvedPlan) {
      throw new ValidationError('Referenced tradingPlanId does not belong to current user.');
    }
    if (input.adaptiveRecommendationId && !linkedRec) {
      throw new ValidationError(
        'Referenced adaptiveRecommendationId does not belong to current user.'
      );
    }

    const classification: TradeClassification = input.tradeClassification ?? 'PRIMARY_SETUP';
    const strategyType: StrategyType = input.strategyType ?? 'OPTIONS_BUYING';

    const txOutcome = await withTransaction(async (conn) => {
      const snapshot = await paperRepo.getOrCreateDailySnapshotForUpdate(conn, userId, today);
      const openPositions = await paperRepo.listOpenPositionsWithConn(conn, userId);
      const [weeklyPnl, monthlyPnl, cumulativePnl] = await Promise.all([
        paperRepo.getPeriodRealizedPnlWithConn(conn, userId, weekStart, today),
        paperRepo.getPeriodRealizedPnlWithConn(conn, userId, monthStart, today),
        paperRepo.getCumulativeRealizedPnlWithConn(conn, userId),
      ]);

      const openRisk = calculateAggregateOpenRisk(
        openPositions,
        resolvedPlan?.config?.capitalRisk.costs
      );
      const openUnrealized = openPositions.reduce((acc, p) => acc + p.unrealizedPnl, 0);

      const evalInput = {
        tradingMode: 'PAPER' as const,
        tradeClassification: classification,
        strategyType,
        symbol: input.symbol,
        exchange: input.exchange,
        instrumentType: input.instrumentType,
        side: input.side,
        quantity: input.quantity,
        lotSize: input.lotSize,
        entryPrice: input.executionPrice,
        stopLossPrice: input.stopLossPrice ?? undefined,
        spreadLegs: input.spreadLegs,
        currentOpenPositionsCount: openPositions.length,
        currentOpenRiskAmount: openRisk,
        currentOpenUnrealizedPnl: openUnrealized,
        tradesExecutedToday: snapshot.tradesCount,
        counterTradesExecutedToday: snapshot.counterTradesCount,
        consecutiveLosses: snapshot.consecutiveLosses,
        lastLossAt: snapshot.lastLossAt,
        cooldownUntil: snapshot.cooldownUntil,
        realizedPnlToday: snapshot.realizedPnl,
        cumulativeRealizedPnl: cumulativePnl,
        peakRealizedPnlToday: snapshot.peakRealizedPnl,
        weeklyRealizedPnl: weeklyPnl,
        monthlyRealizedPnl: monthlyPnl,
        primaryRiskConsumed: snapshot.primaryRiskConsumed,
        counterRiskConsumed: snapshot.counterRiskConsumed,
        experimentalRiskConsumed: snapshot.experimentalRiskConsumed,
        stepwiseLockedFloor: snapshot.stepwiseLockedFloor,
        profitLockTriggered: snapshot.profitLockTriggered,
        dailyLossLocked: snapshot.dailyLossLocked,
      };

      const evaluation = resolvedPlan?.config
        ? riskEngine.evaluateOrderWithPlan(evalInput, resolvedPlan.config)
        : riskEngine.evaluateOrder(evalInput, profile);

      if (!evaluation.allowed) {
        const reason = evaluation.violations.map((v) => v.message).join(' | ');
        const rejectedOrder = await paperRepo.createOrder(
          {
            userId,
            riskProfileId: profile?.id ?? null,
            tradingPlanId: resolvedPlan?.id ?? null,
            tradeClassification: classification,
            strategyType,
            exchange: input.exchange,
            symbol: input.symbol.toUpperCase(),
            instrumentType: input.instrumentType,
            strikePrice: input.strikePrice ?? null,
            expiryDate: input.expiryDate ?? null,
            side: input.side,
            orderType: input.orderType,
            quantity: input.quantity,
            lotSize: input.lotSize,
            limitPrice: input.executionPrice,
            stopLossPrice: input.stopLossPrice ?? null,
            filledPrice: null,
            estimatedRiskAmount: evaluation.estimatedRiskAmount ?? 0,
            estimatedCostsAmount: evaluation.estimatedCostsAmount ?? 0,
            spreadLegs: input.spreadLegs ?? null,
            status: 'REJECTED',
            rejectionReason: reason.slice(0, 255),
          },
          conn
        );
        return { rejected: true as const, reason, rejectedOrder, evaluation };
      }

      const tradeRisk = evaluation.estimatedRiskAmount ?? 0;
      const tradeCosts = evaluation.estimatedCostsAmount ?? 0;

      const filledOrder = await paperRepo.createOrder(
        {
          userId,
          riskProfileId: profile?.id ?? null,
          tradingPlanId: resolvedPlan?.id ?? null,
          adaptiveRecommendationId: linkedRec?.id ?? null,
          tradeClassification: classification,
          strategyType,
          exchange: input.exchange,
          symbol: input.symbol.toUpperCase(),
          instrumentType: input.instrumentType,
          strikePrice: input.strikePrice ?? null,
          expiryDate: input.expiryDate ?? null,
          side: input.side,
          orderType: input.orderType,
          quantity: input.quantity,
          lotSize: input.lotSize,
          limitPrice: input.executionPrice,
          stopLossPrice: input.stopLossPrice ?? null,
          filledPrice: input.executionPrice,
          estimatedRiskAmount: tradeRisk,
          estimatedCostsAmount: tradeCosts,
          spreadLegs: input.spreadLegs ?? null,
          status: 'FILLED',
          rejectionReason: null,
        },
        conn
      );

      const position = await paperRepo.createPosition(
        {
          userId,
          riskProfileId: profile?.id ?? null,
          tradingPlanId: resolvedPlan?.id ?? null,
          tradeClassification: classification,
          strategyType,
          exchange: input.exchange,
          symbol: input.symbol.toUpperCase(),
          instrumentType: input.instrumentType,
          strikePrice: input.strikePrice ?? null,
          expiryDate: input.expiryDate ?? null,
          side: input.side,
          quantity: input.quantity,
          lotSize: input.lotSize,
          averagePrice: input.executionPrice,
          stopLossPrice: input.stopLossPrice ?? null,
          targetPrice: input.targetPrice ?? null,
          estimatedRiskAmount: tradeRisk,
          estimatedCostsAmount: tradeCosts,
          spreadLegs: input.spreadLegs ?? null,
        },
        conn
      );

      const nextPrimaryConsumed =
        classification === 'PRIMARY_SETUP'
          ? Number((snapshot.primaryRiskConsumed + tradeRisk).toFixed(4))
          : snapshot.primaryRiskConsumed;
      const nextCounterConsumed =
        classification === 'COUNTER_DIRECTIONAL'
          ? Number((snapshot.counterRiskConsumed + tradeRisk).toFixed(4))
          : snapshot.counterRiskConsumed;
      const nextExperimentalConsumed =
        classification === 'EXPERIMENTAL'
          ? Number((snapshot.experimentalRiskConsumed + tradeRisk).toFixed(4))
          : snapshot.experimentalRiskConsumed;

      await paperRepo.updateDailySnapshotWithConn(conn, userId, today, {
        realizedPnl: snapshot.realizedPnl,
        peakRealizedPnl: snapshot.peakRealizedPnl,
        tradesCount: snapshot.tradesCount + 1,
        counterTradesCount:
          classification === 'COUNTER_DIRECTIONAL'
            ? snapshot.counterTradesCount + 1
            : snapshot.counterTradesCount,
        consecutiveLosses: snapshot.consecutiveLosses,
        lastLossAt: snapshot.lastLossAt,
        cooldownUntil: snapshot.cooldownUntil,
        primaryRiskConsumed: nextPrimaryConsumed,
        counterRiskConsumed: nextCounterConsumed,
        experimentalRiskConsumed: nextExperimentalConsumed,
        stepwiseLockedFloor: snapshot.stepwiseLockedFloor,
        profitLockTriggered: snapshot.profitLockTriggered,
        dailyLossLocked: snapshot.dailyLossLocked,
        lockedReason: snapshot.lockedReason,
      });

      if (linkedRec) {
        const acceptedSuggestion =
          filledOrder.quantity <= linkedRec.outputs.suggestedQuantity &&
          linkedRec.decision !== 'REJECT' &&
          linkedRec.decision !== 'WAIT_MODIFY_SETUP';
        await adaptiveRepo.linkToOrderWithConn(
          conn,
          linkedRec.id,
          userId,
          filledOrder.id,
          acceptedSuggestion
        );
      }

      return { rejected: false as const, filledOrder, position, evaluation };
    });

    if (txOutcome.rejected) {
      await auditService.record({
        userId,
        actorType: 'SYSTEM',
        action: 'PAPER_ORDER_RISK_REJECTED',
        resourceType: 'PAPER_ORDER',
        resourceId: txOutcome.rejectedOrder.id,
        severity: 'WARN',
        metadata: {
          symbol: txOutcome.rejectedOrder.symbol,
          classification,
          violations: txOutcome.evaluation.violations,
        },
        ipAddress,
      });

      emitToUser(userId, 'risk:violation', {
        orderId: txOutcome.rejectedOrder.id,
        symbol: txOutcome.rejectedOrder.symbol,
        violations: txOutcome.evaluation.violations,
      });

      throw new AppError(txOutcome.reason, 422, 'RISK_LIMIT_BREACHED', {
        order: txOutcome.rejectedOrder,
        evaluation: txOutcome.evaluation,
      });
    }

    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'PAPER_ORDER_FILLED',
      resourceType: 'PAPER_ORDER',
      resourceId: txOutcome.filledOrder.id,
      metadata: {
        symbol: txOutcome.filledOrder.symbol,
        classification,
        strategyType,
        side: txOutcome.filledOrder.side,
        quantity: txOutcome.filledOrder.quantity,
        filledPrice: txOutcome.filledOrder.filledPrice,
      },
      ipAddress,
    });

    emitToUser(userId, 'paper:order_filled', {
      order: txOutcome.filledOrder,
      position: txOutcome.position,
    });

    return {
      order: txOutcome.filledOrder,
      position: txOutcome.position,
      evaluation: txOutcome.evaluation,
    };
  },

  listOrders(userId: string) {
    return paperRepo.listOrders(userId);
  },

  listPositions(userId: string) {
    return paperRepo.listPositions(userId);
  },

  async markPosition(
    userId: string,
    positionId: string,
    input: { lastPrice: number; stopLossPrice?: number | null; targetPrice?: number | null }
  ) {
    const existing = await paperRepo.findPositionByIdAndUser(positionId, userId);
    if (!existing || !existing.isOpen) {
      throw new NotFoundError('Open paper position not found');
    }
    const plan = existing.tradingPlanId
      ? await plansRepo.findByIdAndUser(existing.tradingPlanId, userId)
      : await plansRepo.findActiveByUser(userId);
    const nextSl = input.stopLossPrice !== undefined ? input.stopLossPrice : existing.stopLossPrice;
    const nextTp = input.targetPrice !== undefined ? input.targetPrice : existing.targetPrice;
    const recalculatedRisk = calculateRemainingPositionRisk(
      { ...existing, stopLossPrice: nextSl },
      plan?.config?.capitalRisk.costs
    );
    const updated = await paperRepo.updatePositionMark(
      positionId,
      userId,
      input.lastPrice,
      nextSl,
      nextTp,
      recalculatedRisk
    );
    emitToUser(userId, 'paper:position_updated', updated);
    return updated;
  },

  async closePosition(userId: string, positionId: string, exitPrice: number, ipAddress?: string) {
    const today = getISTDateString();

    const txResult = await withTransaction(async (conn) => {
      const existing = await paperRepo.findPositionByIdAndUserForUpdate(conn, positionId, userId);
      if (!existing) {
        throw new NotFoundError('Paper position not found');
      }
      if (!existing.isOpen) {
        throw new ValidationError('Paper position is already closed');
      }

      const [profile, activePlan] = await Promise.all([
        settingsRepo.findActiveByUser(userId),
        existing.tradingPlanId
          ? plansRepo.findByIdAndUser(existing.tradingPlanId, userId)
          : plansRepo.findActiveByUser(userId),
      ]);

      const diff =
        existing.side === 'BUY'
          ? exitPrice - existing.averagePrice
          : existing.averagePrice - exitPrice;
      const grossPnl = diff * existing.quantity;
      const useNetCosts =
        activePlan?.config?.profitProtection.pnlMethodology === 'NET_AFTER_COSTS' ||
        activePlan?.config?.capitalRisk.costs.includeCostsInRisk;
      const realizedPnl = Number(
        (useNetCosts ? grossPnl - existing.estimatedCostsAmount : grossPnl).toFixed(4)
      );

      const snapshot = await paperRepo.getOrCreateDailySnapshotForUpdate(conn, userId, today);
      const closed = await paperRepo.closePositionWithConn(
        conn,
        positionId,
        userId,
        exitPrice,
        realizedPnl
      );

      const nextRealized = Number((snapshot.realizedPnl + realizedPnl).toFixed(4));
      const nextPeak = Math.max(snapshot.peakRealizedPnl, nextRealized);
      const isLoss = realizedPnl < 0;
      const nextConsecutiveLosses = isLoss ? snapshot.consecutiveLosses + 1 : 0;
      const nowIso = new Date().toISOString();
      const nextLastLossAt = isLoss ? nowIso : snapshot.lastLossAt;

      let nextCooldownUntil = snapshot.cooldownUntil;
      const cooldownMins = activePlan?.config?.counterDirectionalGuard.cooldownMinutesAfterLoss;
      if (isLoss && cooldownMins && cooldownMins > 0) {
        nextCooldownUntil = new Date(Date.now() + cooldownMins * 60 * 1000).toISOString();
      }

      let profitLockTriggered = snapshot.profitLockTriggered;
      let dailyLossLocked = snapshot.dailyLossLocked;
      let weeklyLossLocked = false;
      let monthlyLossLocked = false;
      let lockedReason = snapshot.lockedReason;
      let nextStepwiseFloor = snapshot.stepwiseLockedFloor;

      if (activePlan?.config) {
        const weekStart = getStartOfWeekIST(today);
        const monthStart = getStartOfMonthIST(today);
        const [cumulativePnl, priorWeekPnl, priorMonthPnl] = await Promise.all([
          paperRepo.getCumulativeRealizedPnlWithConn(conn, userId),
          paperRepo.getPeriodRealizedPnlWithConn(conn, userId, weekStart, today),
          paperRepo.getPeriodRealizedPnlWithConn(conn, userId, monthStart, today),
        ]);
        const effectiveCapital = riskEngine.resolveEffectiveCapital(
          activePlan.config,
          cumulativePnl
        );
        const dailyLossBudget = riskEngine.resolveValue(
          activePlan.config.capitalRisk.dailyMaxLossMode,
          activePlan.config.capitalRisk.dailyMaxLossValue,
          effectiveCapital
        );
        const weeklyLossBudget = riskEngine.resolvePeriodLossLimit(
          activePlan.config.capitalRisk.weeklyMaxLossMode,
          activePlan.config.capitalRisk.weeklyMaxLossValue,
          activePlan.config.capitalRisk.weeklyMaxLossAmount,
          effectiveCapital
        );
        const monthlyLossBudget = riskEngine.resolvePeriodLossLimit(
          activePlan.config.capitalRisk.monthlyMaxLossMode,
          activePlan.config.capitalRisk.monthlyMaxLossValue,
          activePlan.config.capitalRisk.monthlyMaxLossAmount,
          effectiveCapital
        );

        // `priorWeekPnl` and `priorMonthPnl` contain `snapshot.realizedPnl` before update; add `realizedPnl` delta once.
        const nextWeeklyPnl = Number((priorWeekPnl + realizedPnl).toFixed(4));
        const nextMonthlyPnl = Number((priorMonthPnl + realizedPnl).toFixed(4));

        const protection = riskEngine.evaluatePlanProfitProtection(
          activePlan.config.profitProtection,
          effectiveCapital,
          nextRealized,
          nextPeak,
          snapshot.stepwiseLockedFloor
        );
        if (protection.stepwiseFloorAmount !== undefined && protection.stepwiseFloorAmount !== null) {
          nextStepwiseFloor = protection.stepwiseFloorAmount;
        }
        const dailyLossBreached = nextRealized <= -dailyLossBudget;
        const weeklyLossBreached = weeklyLossBudget !== null && nextWeeklyPnl <= -weeklyLossBudget;
        const monthlyLossBreached = monthlyLossBudget !== null && nextMonthlyPnl <= -monthlyLossBudget;
        const consecLimit = activePlan.config.capitalRisk.maxConsecutiveLosses;
        const consecBreached = consecLimit !== null && nextConsecutiveLosses >= consecLimit;

        profitLockTriggered = profitLockTriggered || protection.triggered;
        dailyLossLocked = dailyLossLocked || dailyLossBreached || consecBreached;
        weeklyLossLocked = weeklyLossBreached;
        monthlyLossLocked = monthlyLossBreached;

        if (monthlyLossBreached) {
          lockedReason = `Monthly loss limit (₹${monthlyLossBudget}) breached.`;
        } else if (weeklyLossBreached) {
          lockedReason = `Weekly loss limit (₹${weeklyLossBudget}) breached.`;
        } else if (dailyLossBreached && !snapshot.dailyLossLocked) {
          lockedReason = `Daily loss limit (₹${dailyLossBudget}) breached.`;
        } else if (consecBreached && !snapshot.dailyLossLocked) {
          lockedReason = `Max consecutive losses (${consecLimit}) reached.`;
        } else if (protection.triggered && !snapshot.profitLockTriggered) {
          lockedReason = protection.reason ?? 'Profit protection lock triggered.';
        }
      } else {
        const protection = riskEngine.evaluateProfitProtection(profile, nextRealized, nextPeak);
        const dailyLossCap = profile ? riskEngine.resolveDailyLossLimit(profile) : null;
        const dailyLossBreached = dailyLossCap !== null && nextRealized <= -dailyLossCap;

        profitLockTriggered = profitLockTriggered || protection.triggered;
        dailyLossLocked = dailyLossLocked || dailyLossBreached;
        if (dailyLossBreached && !snapshot.dailyLossLocked) {
          lockedReason = `Daily loss limit (${dailyLossCap}) breached.`;
        } else if (protection.triggered && !snapshot.profitLockTriggered) {
          lockedReason = protection.reason ?? 'Profit protection lock triggered.';
        }
      }

      const updatedSnapshot = await paperRepo.updateDailySnapshotWithConn(conn, userId, today, {
        realizedPnl: nextRealized,
        peakRealizedPnl: nextPeak,
        tradesCount: snapshot.tradesCount,
        counterTradesCount: snapshot.counterTradesCount,
        consecutiveLosses: nextConsecutiveLosses,
        lastLossAt: nextLastLossAt,
        cooldownUntil: nextCooldownUntil,
        primaryRiskConsumed: snapshot.primaryRiskConsumed,
        counterRiskConsumed: snapshot.counterRiskConsumed,
        experimentalRiskConsumed: snapshot.experimentalRiskConsumed,
        stepwiseLockedFloor: nextStepwiseFloor,
        profitLockTriggered,
        dailyLossLocked,
        lockedReason,
      });

      return { existing, closed, realizedPnl, updatedSnapshot, weeklyLossLocked, monthlyLossLocked };
    });

    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'PAPER_POSITION_CLOSED',
      resourceType: 'PAPER_POSITION',
      resourceId: positionId,
      metadata: {
        symbol: txResult.existing.symbol,
        exitPrice,
        realizedPnl: txResult.realizedPnl,
        profitLockTriggered: txResult.updatedSnapshot.profitLockTriggered,
        dailyLossLocked: txResult.updatedSnapshot.dailyLossLocked,
        weeklyLossLocked: txResult.weeklyLossLocked,
        monthlyLossLocked: txResult.monthlyLossLocked,
      },
      ipAddress,
    });

    emitToUser(userId, 'paper:position_closed', {
      position: txResult.closed,
      dailySnapshot: txResult.updatedSnapshot,
      weeklyLossLocked: txResult.weeklyLossLocked,
      monthlyLossLocked: txResult.monthlyLossLocked,
    });

    return {
      position: txResult.closed,
      dailySnapshot: txResult.updatedSnapshot,
      weeklyLossLocked: txResult.weeklyLossLocked,
      monthlyLossLocked: txResult.monthlyLossLocked,
    };
  },

  async getDashboardSummary(userId: string): Promise<DashboardSummary> {
    const today = getISTDateString();
    const [profile, activePlan, dailyRisk, positions, closedAsc, recentOrders, cumulativePnl] =
      await Promise.all([
        settingsRepo.findActiveByUser(userId),
        plansRepo.findActiveByUser(userId),
        paperRepo.getOrCreateDailySnapshot(userId, today),
        paperRepo.listPositions(userId),
        paperRepo.listClosedPositionsAsc(userId),
        paperRepo.listOrders(userId, 10),
        paperRepo.getCumulativeRealizedPnl(userId),
      ]);

    const openPositions = positions.filter((p) => p.isOpen);
    const unrealizedPnl = Number(
      openPositions.reduce((acc, p) => acc + p.unrealizedPnl, 0).toFixed(2)
    );
    const openRisk = calculateAggregateOpenRisk(
      openPositions,
      activePlan?.config?.capitalRisk.costs
    );

    const budgetSummary = activePlan?.config
      ? riskEngine.computePlanBudgetSummary(
          activePlan.config,
          dailyRisk,
          openRisk,
          cumulativePnl
        )
      : null;

    const wins = closedAsc.filter((p) => p.realizedPnl > 0).length;
    const winRatePct =
      closedAsc.length > 0 ? Number(((wins / closedAsc.length) * 100).toFixed(1)) : null;

    let cumulative = 0;
    const equityCurve = closedAsc.map((pos, idx) => {
      cumulative = Number((cumulative + pos.realizedPnl).toFixed(2));
      return {
        label: `#${idx + 1} ${pos.symbol}`,
        cumulativePnl: cumulative,
      };
    });

    return {
      tradingMode: 'PAPER',
      activeProfile: profile
        ? {
            id: profile.id,
            profileName: profile.profileName,
            capitalAllocated: profile.capitalAllocated,
            maxDailyLossPct: profile.maxDailyLossPct,
            maxDailyLossAbs: profile.maxDailyLossAbs,
            maxTradesPerDay: profile.maxTradesPerDay,
            maxOpenPositions: profile.maxOpenPositions,
            profitLockEnabled: profile.profitLockEnabled,
            profitLockTriggerPct: profile.profitLockTriggerPct,
            trailingDrawdownPct: profile.trailingDrawdownPct,
          }
        : null,
      activePlan: activePlan
        ? {
            id: activePlan.id,
            title: activePlan.title,
            planType: activePlan.planType,
            marketBias: activePlan.marketBias,
            version: activePlan.version,
            config: activePlan.config,
          }
        : null,
      budgetSummary,
      dailyRisk,
      openPositionsCount: openPositions.length,
      unrealizedPnl,
      totalClosedTrades: closedAsc.length,
      winRatePct,
      equityCurve,
      recentOrders,
    };
  },
};

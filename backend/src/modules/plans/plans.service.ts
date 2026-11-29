import { withTransaction } from '../../db/pool';
import { AppError, NotFoundError, ValidationError } from '../../utils/errors';
import {
  getISTDateString,
  getStartOfMonthIST,
  getStartOfWeekIST,
} from '../../utils/ist';
import { auditService } from '../audit/audit.service';
import { paperRepo } from '../paper-trading/paper.repo';
import { riskEngine } from '../risk/risk.engine';
import { calculateAggregateOpenRisk } from '../risk/spread.calculator';
import { settingsRepo } from '../settings/settings.repo';
import { plansRepo, type PlanWriteInput } from './plans.repo';
import type { DailyRiskSnapshot, PlanRiskBudgetSummary, TradingPlan, TradingPlanConfig } from '../../shared';

/**
 * Pure policy check for plan activation / mid-session switching.
 * Guarantees:
 * - Switching plans never bypasses active daily/weekly/monthly loss or profit-protection lockouts.
 * - Switching plans cannot relax limits below existing open positions/open risk or already realized losses.
 * - Daily snapshot counters & consumed budgets are never reset on plan switch.
 */
export function validatePlanActivationTransition(
  targetPlan: TradingPlan,
  snapshot: Pick<
    DailyRiskSnapshot,
    | 'realizedPnl'
    | 'profitLockTriggered'
    | 'dailyLossLocked'
    | 'primaryRiskConsumed'
    | 'counterRiskConsumed'
    | 'experimentalRiskConsumed'
  >,
  openPositionsCount: number,
  currentOpenRiskAmount: number,
  cumulativeRealizedPnl = 0,
  weeklyRealizedPnl?: number,
  monthlyRealizedPnl?: number
): void {
  if (snapshot.dailyLossLocked) {
    throw new AppError(
      'Cannot switch active Trading Plan while a Daily Loss Lock is active for this session.',
      422,
      'RISK_LIMIT_BREACHED'
    );
  }
  if (snapshot.profitLockTriggered) {
    throw new AppError(
      'Cannot switch active Trading Plan while a Profit Protection Lock is active for this session.',
      422,
      'RISK_LIMIT_BREACHED'
    );
  }

  const cfg = targetPlan.config;
  if (!cfg) return;

  if (
    cfg.capitalRisk.maxOpenPositions !== null &&
    openPositionsCount > cfg.capitalRisk.maxOpenPositions
  ) {
    throw new AppError(
      `Cannot activate plan: open positions (${openPositionsCount}) exceed target plan limit (${cfg.capitalRisk.maxOpenPositions}).`,
      422,
      'RISK_LIMIT_BREACHED'
    );
  }

  const budget = riskEngine.computePlanBudgetSummary(
    cfg,
    snapshot,
    currentOpenRiskAmount,
    cumulativeRealizedPnl
  );

  if (currentOpenRiskAmount > budget.maxTotalOpenRiskAmount) {
    throw new AppError(
      `Cannot activate plan: current open risk (₹${currentOpenRiskAmount}) exceeds target plan max total open risk (₹${budget.maxTotalOpenRiskAmount}).`,
      422,
      'RISK_LIMIT_BREACHED'
    );
  }

  if (snapshot.realizedPnl <= -budget.dailyLossBudget) {
    throw new AppError(
      `Cannot activate plan: today's realized loss (₹${snapshot.realizedPnl}) already breaches target plan daily loss budget (₹${budget.dailyLossBudget}).`,
      422,
      'RISK_LIMIT_BREACHED'
    );
  }

  if (
    budget.weeklyLossBudget !== null &&
    weeklyRealizedPnl !== undefined &&
    weeklyRealizedPnl <= -budget.weeklyLossBudget
  ) {
    throw new AppError(
      `Cannot activate plan: weekly realized loss (₹${weeklyRealizedPnl}) already breaches target plan weekly loss limit (₹${budget.weeklyLossBudget}).`,
      422,
      'RISK_LIMIT_BREACHED'
    );
  }

  if (
    budget.monthlyLossBudget !== null &&
    monthlyRealizedPnl !== undefined &&
    monthlyRealizedPnl <= -budget.monthlyLossBudget
  ) {
    throw new AppError(
      `Cannot activate plan: monthly realized loss (₹${monthlyRealizedPnl}) already breaches target plan monthly loss limit (₹${budget.monthlyLossBudget}).`,
      422,
      'RISK_LIMIT_BREACHED'
    );
  }
}

export const plansService = {
  listPlans(userId: string) {
    return plansRepo.listByUser(userId);
  },

  async getActivePlan(userId: string) {
    return plansRepo.findActiveByUser(userId);
  },

  previewPlanBudget(config: TradingPlanConfig): PlanRiskBudgetSummary {
    return riskEngine.computePlanBudgetSummary(config, {}, 0, 0);
  },

  async createPlan(userId: string, input: PlanWriteInput, ipAddress?: string) {
    if (input.riskProfileId) {
      const ownsProfile = await settingsRepo.findByIdAndUser(input.riskProfileId, userId);
      if (!ownsProfile) {
        throw new ValidationError('Referenced riskProfileId does not belong to current user.');
      }
    }

    const shouldActivate = Boolean(input.isActive);
    const plan = await plansRepo.create(userId, {
      ...input,
      isActive: false, // Create first, then enforce activation guard if requested
    });

    if (shouldActivate) {
      return this.activatePlan(plan.id, userId, ipAddress);
    }

    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'TRADING_PLAN_CREATED',
      resourceType: 'TRADING_PLAN',
      resourceId: plan.id,
      metadata: { planDate: plan.planDate, bias: plan.marketBias, status: plan.status },
      ipAddress,
    });
    return plan;
  },

  async updatePlan(id: string, userId: string, input: PlanWriteInput, ipAddress?: string) {
    const existing = await plansRepo.findByIdAndUser(id, userId);
    if (!existing) throw new NotFoundError('Trading plan not found');

    if (input.riskProfileId) {
      const ownsProfile = await settingsRepo.findByIdAndUser(input.riskProfileId, userId);
      if (!ownsProfile) {
        throw new ValidationError('Referenced riskProfileId does not belong to current user.');
      }
    }

    // If modifying the currently active plan or activating it, verify open positions & daily/weekly/monthly locks
    if (existing.isActive || input.isActive) {
      const today = getISTDateString();
      const weekStart = getStartOfWeekIST(today);
      const monthStart = getStartOfMonthIST(today);
      const [snapshot, positions, cumulativePnl, weeklyPnl, monthlyPnl] = await Promise.all([
        paperRepo.getOrCreateDailySnapshot(userId, today),
        paperRepo.listPositions(userId),
        paperRepo.getCumulativeRealizedPnl(userId),
        paperRepo.getPeriodRealizedPnl(userId, weekStart, today),
        paperRepo.getPeriodRealizedPnl(userId, monthStart, today),
      ]);
      const openPositions = positions.filter((p) => p.isOpen);
      const currentOpenRisk = calculateAggregateOpenRisk(
        openPositions,
        input.config?.capitalRisk.costs
      );

      validatePlanActivationTransition(
        {
          ...existing,
          ...input,
          config: input.config ?? null,
        },
        snapshot,
        openPositions.length,
        currentOpenRisk,
        cumulativePnl,
        weeklyPnl,
        monthlyPnl
      );
    }

    const updated = await plansRepo.update(id, userId, input);
    if (!updated) throw new NotFoundError('Trading plan not found');

    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'TRADING_PLAN_UPDATED',
      resourceType: 'TRADING_PLAN',
      resourceId: updated.id,
      metadata: { status: updated.status, version: updated.version, isActive: updated.isActive },
      ipAddress,
    });
    return updated;
  },

  async activatePlan(id: string, userId: string, ipAddress?: string): Promise<TradingPlan> {
    const targetPlan = await plansRepo.findByIdAndUser(id, userId);
    if (!targetPlan) throw new NotFoundError('Trading plan not found');
    if (!targetPlan.config) {
      throw new ValidationError('Cannot activate a Trading Plan without a saved Risk Configuration.');
    }

    const today = getISTDateString();
    const weekStart = getStartOfWeekIST(today);
    const monthStart = getStartOfMonthIST(today);

    await withTransaction(async (conn) => {
      const snapshot = await paperRepo.getOrCreateDailySnapshotForUpdate(conn, userId, today);
      const openPositions = await paperRepo.listOpenPositionsWithConn(conn, userId);
      const currentOpenRisk = calculateAggregateOpenRisk(
        openPositions,
        targetPlan.config?.capitalRisk.costs
      );
      const [cumulativePnl, weeklyPnl, monthlyPnl] = await Promise.all([
        paperRepo.getCumulativeRealizedPnlWithConn(conn, userId),
        paperRepo.getPeriodRealizedPnlWithConn(conn, userId, weekStart, today),
        paperRepo.getPeriodRealizedPnlWithConn(conn, userId, monthStart, today),
      ]);

      validatePlanActivationTransition(
        targetPlan,
        snapshot,
        openPositions.length,
        currentOpenRisk,
        cumulativePnl,
        weeklyPnl,
        monthlyPnl
      );

      // Explicitly preserve daily snapshot (realized P&L, locks, consumed risk) on plan switch!
      await plansRepo.setActiveWithConn(conn, id, userId);
    });

    const activated = await plansRepo.findByIdAndUser(id, userId);
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'TRADING_PLAN_ACTIVATED',
      resourceType: 'TRADING_PLAN',
      resourceId: id,
      metadata: { title: targetPlan.title, version: targetPlan.version },
      ipAddress,
    });
    return activated!;
  },

  async deletePlan(id: string, userId: string, ipAddress?: string) {
    const existing = await plansRepo.findByIdAndUser(id, userId);
    if (!existing) throw new NotFoundError('Trading plan not found');
    if (existing.isActive) {
      throw new ValidationError('Cannot delete the currently active Trading Plan. Activate another plan first.');
    }
    await plansRepo.remove(id, userId);
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'TRADING_PLAN_DELETED',
      resourceType: 'TRADING_PLAN',
      resourceId: id,
      ipAddress,
    });
  },
};

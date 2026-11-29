import { FeatureDisabledError, NotFoundError, ValidationError } from '../../utils/errors';
import { auditService } from '../audit/audit.service';
import { settingsRepo } from './settings.repo';
import type { TradingRiskProfile } from '@ptrm/shared';

type RiskProfileInput = Omit<TradingRiskProfile, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;

function validateRiskProfileCoherence(input: RiskProfileInput): void {
  if (input.profitLockEnabled) {
    if (input.profitLockTriggerPct === null || input.profitLockTriggerPct === undefined) {
      throw new ValidationError('Profit lock trigger (%) is required when profit lock is enabled.');
    }
    if (input.trailingDrawdownPct === null || input.trailingDrawdownPct === undefined) {
      throw new ValidationError('Trailing drawdown (%) is required when profit lock is enabled.');
    }
    if (input.trailingDrawdownPct >= input.profitLockTriggerPct) {
      throw new ValidationError(
        'Trailing drawdown (%) must be strictly less than profit lock trigger (%).'
      );
    }
  }
  if (
    input.maxRiskPerTradePct !== null &&
    input.maxRiskPerTradePct !== undefined &&
    input.maxDailyLossPct !== null &&
    input.maxDailyLossPct !== undefined &&
    input.maxRiskPerTradePct > input.maxDailyLossPct
  ) {
    throw new ValidationError('Max risk per trade (%) cannot exceed max daily loss (%).');
  }
}

export const settingsService = {
  async listRiskProfiles(userId: string): Promise<TradingRiskProfile[]> {
    return settingsRepo.listProfilesByUser(userId);
  },

  async createRiskProfile(
    userId: string,
    input: RiskProfileInput,
    ipAddress?: string
  ): Promise<TradingRiskProfile> {
    if (input.tradingMode === 'LIVE') {
      await auditService.record({
        userId,
        actorType: 'USER',
        action: 'LIVE_MODE_BLOCKED',
        resourceType: 'RISK_PROFILE',
        severity: 'WARN',
        ipAddress,
      });
      throw new FeatureDisabledError('LIVE trading mode is disabled in Phase 1. Only PAPER mode is allowed.');
    }
    validateRiskProfileCoherence(input);

    const created = await settingsRepo.createProfile(userId, input);
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'RISK_PROFILE_CREATED',
      resourceType: 'RISK_PROFILE',
      resourceId: created.id,
      ipAddress,
    });
    return created;
  },

  async updateRiskProfile(
    id: string,
    userId: string,
    input: RiskProfileInput,
    ipAddress?: string
  ): Promise<TradingRiskProfile> {
    if (input.tradingMode === 'LIVE') {
      await auditService.record({
        userId,
        actorType: 'USER',
        action: 'LIVE_MODE_BLOCKED',
        resourceType: 'RISK_PROFILE',
        resourceId: id,
        severity: 'WARN',
        ipAddress,
      });
      throw new FeatureDisabledError('LIVE trading mode is disabled in Phase 1. Only PAPER mode is allowed.');
    }
    validateRiskProfileCoherence(input);

    const updated = await settingsRepo.updateProfile(id, userId, input);
    if (!updated) {
      throw new NotFoundError('Risk profile not found');
    }
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'RISK_PROFILE_UPDATED',
      resourceType: 'RISK_PROFILE',
      resourceId: updated.id,
      ipAddress,
    });
    return updated;
  },
};

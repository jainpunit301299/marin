import { env } from '../../config/env';
import { decryptSecret, encryptSecret, maskSecret } from '../../utils/crypto';
import { FeatureDisabledError, NotFoundError, ProviderError, ValidationError } from '../../utils/errors';
import { redactSensitive } from '../../utils/logger';
import { auditService } from '../audit/audit.service';
import { aiProviderRegistry } from './ai.registry';
import { aiRepo, type AIProviderInternalRecord } from './ai.repo';
import type {
  AIAnalysisRequest,
  AIAnalysisResponse,
  AIProviderConfigView,
  AIProviderId,
  AIProviderSettings,
} from '@ptrm/shared';

function toPublicView(record: AIProviderInternalRecord): AIProviderConfigView {
  return {
    id: record.id,
    providerId: record.providerId,
    displayName: record.displayName,
    modelId: record.modelId,
    hasApiKey: record.hasApiKey,
    keyHint: record.keyHint,
    settings: record.settings,
    isDefault: record.isDefault,
    isEnabled: record.isEnabled,
    updatedAt: record.updatedAt,
  };
}

export const aiService = {
  getCatalog() {
    return aiProviderRegistry.listCatalog();
  },

  async listConfigs(userId: string): Promise<AIProviderConfigView[]> {
    const records = await aiRepo.listByUser(userId);
    return records.map(toPublicView);
  },

  async createConfig(
    userId: string,
    input: {
      providerId: AIProviderId;
      displayName: string;
      modelId: string;
      apiKey?: string;
      settings: AIProviderSettings;
      isDefault: boolean;
      isEnabled: boolean;
    },
    ipAddress?: string
  ): Promise<AIProviderConfigView> {
    const adapter = aiProviderRegistry.get(input.providerId);
    if (!adapter.validateModel(input.modelId)) {
      throw new ValidationError(
        `Model '${input.modelId}' is not supported by provider '${input.providerId}'`
      );
    }

    const encryptedApiKey = input.apiKey ? encryptSecret(input.apiKey, env.ENCRYPTION_KEY) : null;
    const keyHint = input.apiKey ? maskSecret(input.apiKey) : null;

    const created = await aiRepo.create(userId, {
      providerId: input.providerId,
      displayName: input.displayName,
      modelId: input.modelId,
      encryptedApiKey,
      keyHint,
      settings: input.settings,
      isDefault: input.isDefault,
      isEnabled: input.isEnabled,
    });

    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'AI_PROVIDER_CONFIGURED',
      resourceType: 'AI_PROVIDER',
      resourceId: created.id,
      metadata: {
        providerId: created.providerId,
        modelId: created.modelId,
        hasApiKey: created.hasApiKey,
      },
      ipAddress,
    });

    return toPublicView(created);
  },

  async updateConfig(
    id: string,
    userId: string,
    input: {
      providerId: AIProviderId;
      displayName: string;
      modelId: string;
      apiKey?: string;
      settings: AIProviderSettings;
      isDefault: boolean;
      isEnabled: boolean;
    },
    ipAddress?: string
  ): Promise<AIProviderConfigView> {
    const adapter = aiProviderRegistry.get(input.providerId);
    if (!adapter.validateModel(input.modelId)) {
      throw new ValidationError(
        `Model '${input.modelId}' is not supported by provider '${input.providerId}'`
      );
    }

    const encryptedApiKey = input.apiKey
      ? encryptSecret(input.apiKey, env.ENCRYPTION_KEY)
      : undefined;
    const keyHint = input.apiKey ? maskSecret(input.apiKey) : undefined;

    const updated = await aiRepo.update(id, userId, {
      providerId: input.providerId,
      displayName: input.displayName,
      modelId: input.modelId,
      encryptedApiKey,
      keyHint,
      settings: input.settings,
      isDefault: input.isDefault,
      isEnabled: input.isEnabled,
    });

    if (!updated) {
      throw new NotFoundError('AI provider configuration not found');
    }

    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'AI_PROVIDER_UPDATED',
      resourceType: 'AI_PROVIDER',
      resourceId: updated.id,
      metadata: {
        providerId: updated.providerId,
        modelId: updated.modelId,
        keyRotated: Boolean(input.apiKey),
      },
      ipAddress,
    });

    return toPublicView(updated);
  },

  async deleteConfig(id: string, userId: string, ipAddress?: string): Promise<void> {
    const removed = await aiRepo.remove(id, userId);
    if (!removed) {
      throw new NotFoundError('AI provider configuration not found');
    }
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'AI_PROVIDER_DELETED',
      resourceType: 'AI_PROVIDER',
      resourceId: id,
      ipAddress,
    });
  },

  async analyze(
    userId: string,
    request: AIAnalysisRequest,
    ipAddress?: string
  ): Promise<AIAnalysisResponse> {
    const configs = await aiRepo.listByUser(userId);
    const enabledConfigs = configs.filter((c) => c.isEnabled);

    const target = request.providerConfigId
      ? enabledConfigs.find((c) => c.id === request.providerConfigId)
      : enabledConfigs.find((c) => c.isDefault) ?? enabledConfigs[0];

    if (!target) {
      throw new ValidationError(
        'No enabled AI provider configuration found. Configure an AI provider in AI Provider Settings.'
      );
    }

    if (!target.encryptedApiKey) {
      throw new ValidationError(
        `AI provider '${target.displayName}' does not have an API key configured.`
      );
    }

    const adapter = aiProviderRegistry.get(target.providerId);
    if (adapter.capabilities.canExecuteTrades) {
      throw new FeatureDisabledError('AI trade execution is strictly forbidden.');
    }
    if (!adapter.validateModel(target.modelId)) {
      throw new ValidationError(
        `Configured model '${target.modelId}' is no longer supported by '${target.providerId}'.`
      );
    }

    const apiKey = decryptSecret(target.encryptedApiKey, env.ENCRYPTION_KEY);
    const sanitizedRequest: AIAnalysisRequest = {
      ...request,
      context: request.context
        ? ((redactSensitive(request.context) ?? {}) as Record<string, unknown>)
        : undefined,
    };

    try {
      const response = await adapter.analyze(sanitizedRequest, {
        apiKey,
        modelId: target.modelId,
        settings: target.settings,
      });

      await auditService.record({
        userId,
        actorType: 'AI',
        action: 'AI_ANALYSIS_COMPLETED',
        resourceType: 'AI_PROVIDER',
        resourceId: target.id,
        metadata: {
          providerId: target.providerId,
          modelId: target.modelId,
          task: request.task,
        },
        ipAddress,
      });

      return response;
    } catch (err) {
      await auditService.record({
        userId,
        actorType: 'AI',
        action: 'AI_ANALYSIS_FAILED',
        resourceType: 'AI_PROVIDER',
        resourceId: target.id,
        severity: 'WARN',
        metadata: {
          providerId: target.providerId,
          task: request.task,
          code: err instanceof ProviderError ? err.code : 'PROVIDER_ERROR',
        },
        ipAddress,
      });
      throw err;
    }
  },
};

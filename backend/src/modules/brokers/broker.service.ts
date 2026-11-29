import { env } from '../../config/env';
import { encryptSecret, maskSecret } from '../../utils/crypto';
import { FeatureDisabledError, NotFoundError } from '../../utils/errors';
import { redactSensitive } from '../../utils/logger';
import { auditService } from '../audit/audit.service';
import { brokerRegistry } from './broker.registry';
import { brokerRepo, type BrokerInternalRecord } from './broker.repo';
import type { BrokerConnectionView, BrokerEnvironment, BrokerId } from '../../shared';

function toPublicView(record: BrokerInternalRecord): BrokerConnectionView {
  return {
    id: record.id,
    brokerId: record.brokerId,
    displayName: record.displayName,
    environment: record.environment,
    hasCredentials: record.hasCredentials,
    credentialHint: record.credentialHint,
    accountConfig: (redactSensitive(record.accountConfig) ?? {}) as Record<string, unknown>,
    capabilities: record.capabilities,
    connectionStatus: record.connectionStatus,
    isEnabled: record.isEnabled,
    lastVerifiedAt: record.lastVerifiedAt,
    updatedAt: record.updatedAt,
  };
}

function buildCredentialHint(credentials: Record<string, string> | undefined): string | null {
  if (!credentials) return null;
  const values = Object.values(credentials).filter((v) => v && v.trim().length > 0);
  if (values.length === 0) return null;
  const first = values[0];
  return first ? maskSecret(first) : '****';
}

export const brokerService = {
  getCatalog() {
    return brokerRegistry.listCatalog();
  },

  async listConnections(userId: string): Promise<BrokerConnectionView[]> {
    const rows = await brokerRepo.listByUser(userId);
    return rows.map(toPublicView);
  },

  async createConnection(
    userId: string,
    input: {
      brokerId: BrokerId;
      displayName: string;
      environment: BrokerEnvironment;
      credentials?: Record<string, string>;
      accountConfig: Record<string, unknown>;
      isEnabled: boolean;
    },
    ipAddress?: string
  ): Promise<BrokerConnectionView> {
    if (input.environment === 'LIVE' && input.isEnabled) {
      throw new FeatureDisabledError(
        'Enabling LIVE broker connections is disabled in Phase 1 (Paper Trading Foundation).'
      );
    }

    const adapter = brokerRegistry.get(input.brokerId);
    const hasNonEmptyCreds = Boolean(
      input.credentials && Object.values(input.credentials).some((v) => v.trim().length > 0)
    );
    const encryptedCredentials = hasNonEmptyCreds
      ? encryptSecret(JSON.stringify(input.credentials), env.ENCRYPTION_KEY)
      : null;
    const credentialHint = hasNonEmptyCreds ? buildCredentialHint(input.credentials) : null;

    const created = await brokerRepo.create(userId, {
      brokerId: input.brokerId,
      displayName: input.displayName,
      environment: input.environment,
      encryptedCredentials,
      credentialHint,
      accountConfig: input.accountConfig,
      capabilities: adapter.capabilities,
      connectionStatus: hasNonEmptyCreds ? 'CONFIGURED' : 'DISCONNECTED',
      isEnabled: input.environment === 'PAPER' ? input.isEnabled : false,
    });

    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'BROKER_PROFILE_CREATED',
      resourceType: 'BROKER_CONNECTION',
      resourceId: created.id,
      metadata: {
        brokerId: created.brokerId,
        environment: created.environment,
        hasCredentials: created.hasCredentials,
      },
      ipAddress,
    });

    return toPublicView(created);
  },

  async updateConnection(
    id: string,
    userId: string,
    input: {
      brokerId: BrokerId;
      displayName: string;
      environment: BrokerEnvironment;
      credentials?: Record<string, string>;
      accountConfig: Record<string, unknown>;
      isEnabled: boolean;
    },
    ipAddress?: string
  ): Promise<BrokerConnectionView> {
    if (input.environment === 'LIVE' && input.isEnabled) {
      throw new FeatureDisabledError(
        'Enabling LIVE broker connections is disabled in Phase 1 (Paper Trading Foundation).'
      );
    }

    const adapter = brokerRegistry.get(input.brokerId);
    const hasNonEmptyCreds = Boolean(
      input.credentials && Object.values(input.credentials).some((v) => v.trim().length > 0)
    );
    const encryptedCredentials = hasNonEmptyCreds
      ? encryptSecret(JSON.stringify(input.credentials), env.ENCRYPTION_KEY)
      : undefined;
    const credentialHint = hasNonEmptyCreds ? buildCredentialHint(input.credentials) : undefined;

    const updated = await brokerRepo.update(id, userId, {
      brokerId: input.brokerId,
      displayName: input.displayName,
      environment: input.environment,
      encryptedCredentials,
      credentialHint,
      accountConfig: input.accountConfig,
      capabilities: adapter.capabilities,
      connectionStatus: hasNonEmptyCreds ? 'CONFIGURED' : 'DISCONNECTED',
      isEnabled: input.environment === 'PAPER' ? input.isEnabled : false,
    });

    if (!updated) {
      throw new NotFoundError('Broker connection not found');
    }

    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'BROKER_PROFILE_UPDATED',
      resourceType: 'BROKER_CONNECTION',
      resourceId: updated.id,
      metadata: {
        brokerId: updated.brokerId,
        environment: updated.environment,
        credentialsUpdated: hasNonEmptyCreds,
      },
      ipAddress,
    });

    return toPublicView(updated);
  },

  async deleteConnection(id: string, userId: string, ipAddress?: string): Promise<void> {
    const removed = await brokerRepo.remove(id, userId);
    if (!removed) {
      throw new NotFoundError('Broker connection not found');
    }
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'BROKER_PROFILE_DELETED',
      resourceType: 'BROKER_CONNECTION',
      resourceId: id,
      ipAddress,
    });
  },

  async attemptConnect(id: string, userId: string, ipAddress?: string): Promise<never> {
    const connection = await brokerRepo.findByIdAndUser(id, userId);
    if (!connection) {
      throw new NotFoundError('Broker connection not found');
    }
    await auditService.record({
      userId,
      actorType: 'USER',
      action: 'BROKER_LIVE_CONNECT_BLOCKED',
      resourceType: 'BROKER_CONNECTION',
      resourceId: id,
      severity: 'WARN',
      metadata: { brokerId: connection.brokerId, reason: 'PHASE_1_PAPER_ONLY' },
      ipAddress,
    });
    const adapter = brokerRegistry.get(connection.brokerId);
    await adapter.authenticate({});
    throw new FeatureDisabledError('Live broker connection is disabled in Phase 1.');
  },
};

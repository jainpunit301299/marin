import { auditRepo, type CreateAuditInput } from './audit.repo';
import { redactSensitive, logger } from '../../utils/logger';

export const auditService = {
  async record(input: CreateAuditInput): Promise<void> {
    try {
      const sanitizedMeta = (redactSensitive(input.metadata ?? {}) ?? {}) as Record<string, unknown>;
      await auditRepo.insert({
        ...input,
        metadata: sanitizedMeta,
      });
    } catch (err) {
      // Never crash primary request flow if audit DB write fails when DB is degraded
      logger.warn('Failed to persist audit log entry', {
        action: input.action,
        error: (err as Error).message,
      });
    }
  },

  async listUserLogs(userId: string, page = 1, pageSize = 50) {
    const offset = (Math.max(1, page) - 1) * pageSize;
    const result = await auditRepo.listByUser(userId, pageSize, offset);
    return {
      ...result,
      page,
      pageSize,
    };
  },
};

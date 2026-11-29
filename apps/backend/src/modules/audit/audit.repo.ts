import type { RowDataPacket } from 'mysql2/promise';
import { executeStatement, queryRows } from '../../db/pool';
import type { AuditActorType, AuditLogEntry, AuditSeverity } from '@ptrm/shared';

interface AuditRow extends RowDataPacket {
  id: number;
  user_id: string | null;
  actor_type: AuditActorType;
  action: string;
  resource_type: string;
  resource_id: string | null;
  severity: AuditSeverity;
  metadata_json: string | Record<string, unknown>;
  ip_address: string | null;
  created_at: Date | string;
}

export interface CreateAuditInput {
  userId?: string | null;
  actorType?: AuditActorType;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  severity?: AuditSeverity;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

function mapAuditRow(row: AuditRow): AuditLogEntry {
  const parsedMeta =
    typeof row.metadata_json === 'string'
      ? (JSON.parse(row.metadata_json) as Record<string, unknown>)
      : row.metadata_json ?? {};

  return {
    id: Number(row.id),
    userId: row.user_id,
    actorType: row.actor_type,
    action: row.action,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    severity: row.severity,
    metadata: parsedMeta,
    ipAddress: row.ip_address,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export const auditRepo = {
  async insert(input: CreateAuditInput): Promise<void> {
    await executeStatement(
      `INSERT INTO audit_logs
        (user_id, actor_type, action, resource_type, resource_id, severity, metadata_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.userId ?? null,
        input.actorType ?? 'SYSTEM',
        input.action,
        input.resourceType,
        input.resourceId ?? null,
        input.severity ?? 'INFO',
        JSON.stringify(input.metadata ?? {}),
        input.ipAddress ?? null,
      ]
    );
  },

  async listByUser(userId: string, limit = 50, offset = 0): Promise<{ items: AuditLogEntry[]; total: number }> {
    const safeLimit = Math.min(Math.max(1, Math.trunc(limit)), 200);
    const safeOffset = Math.max(0, Math.trunc(offset));

    const rows = await queryRows<AuditRow[]>(
      `SELECT id, user_id, actor_type, action, resource_type, resource_id, severity, metadata_json, ip_address, created_at
       FROM audit_logs
       WHERE user_id = ? OR user_id IS NULL
       ORDER BY created_at DESC, id DESC
       LIMIT ${safeLimit} OFFSET ${safeOffset}`,
      [userId]
    );

    const countRows = await queryRows<(RowDataPacket & { total: number })[]>(
      `SELECT COUNT(*) AS total FROM audit_logs WHERE user_id = ? OR user_id IS NULL`,
      [userId]
    );

    return {
      items: rows.map(mapAuditRow),
      total: Number(countRows[0]?.total ?? 0),
    };
  },
};

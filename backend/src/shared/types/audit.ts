export type AuditActorType = 'USER' | 'SYSTEM' | 'AI' | 'BROKER';
export type AuditSeverity = 'INFO' | 'WARN' | 'CRITICAL';

export interface AuditLogEntry {
  id: number;
  userId: string | null;
  actorType: AuditActorType;
  action: string;
  resourceType: string;
  resourceId: string | null;
  severity: AuditSeverity;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
}

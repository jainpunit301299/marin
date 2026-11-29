import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { AuditLogEntry, PaginatedResponse } from '@ptrm/shared';
import { apiClient, ApiClientError } from '../lib/api';
import { formatISTDateTime } from '../lib/formatters';
import { Card } from '../components/ui/Card';
import { Badge, type BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';

const SEVERITY_MAP: Record<AuditLogEntry['severity'], BadgeVariant> = {
  INFO: 'neutral',
  WARN: 'warning',
  CRITICAL: 'danger',
};

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<PaginatedResponse<AuditLogEntry>>('/audit-logs?page=1&pageSize=50');
      setLogs(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const columns: ColumnDef<AuditLogEntry>[] = [
    {
      key: 'time',
      header: 'Timestamp (IST)',
      render: (r) => <span className="font-mono-nums text-[11px]">{formatISTDateTime(r.createdAt)}</span>,
    },
    {
      key: 'severity',
      header: 'Severity',
      render: (r) => <Badge variant={SEVERITY_MAP[r.severity]}>{r.severity}</Badge>,
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (r) => <span className="font-mono-nums text-[11px] text-slate-600">{r.actorType}</span>,
    },
    {
      key: 'action',
      header: 'Action',
      render: (r) => <span className="font-semibold text-slate-900">{r.action}</span>,
    },
    {
      key: 'resource',
      header: 'Resource',
      render: (r) => (
        <span className="text-[11px] text-slate-500">
          {r.resourceType}
          {r.resourceId ? ` (${r.resourceId.slice(0, 8)}…)` : ''}
        </span>
      ),
    },
    {
      key: 'meta',
      header: 'Metadata',
      render: (r) => (
        <span className="font-mono-nums text-[11px] text-slate-500">
          {Object.keys(r.metadata).length > 0 ? JSON.stringify(r.metadata) : '—'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 uppercase">
              Audit Logs
            </h1>
            <Badge variant="success">Immutable Trail</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Security, authentication, risk configuration, and blocked execution telemetry ({total}{' '}
            total events).
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={() => void loadLogs()} disabled={loading}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
          {error}
        </div>
      )}

      <Card title="Recent Audit Events">
        {loading ? (
          <div className="py-6 text-center text-xs text-slate-500">Loading audit logs...</div>
        ) : (
          <DataTable
            columns={columns}
            data={logs}
            rowKey={(r) => r.id}
            emptyMessage="No audit log entries recorded yet."
          />
        )}
      </Card>
    </div>
  );
}

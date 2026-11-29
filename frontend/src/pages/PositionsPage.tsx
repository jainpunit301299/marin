import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { PaperPosition } from '@ptrm/shared';
import { apiClient, ApiClientError } from '../lib/api';
import { formatINR, formatISTDateTime } from '../lib/formatters';
import { useNotifications } from '../context/NotificationContext';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';

export function PositionsPage() {
  const { notify } = useNotifications();
  const [positions, setPositions] = useState<PaperPosition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [markTarget, setMarkTarget] = useState<PaperPosition | null>(null);
  const [markLtp, setMarkLtp] = useState('');
  const [markSl, setMarkSl] = useState('');
  const [markTp, setMarkTp] = useState('');

  const [closeTarget, setCloseTarget] = useState<PaperPosition | null>(null);
  const [exitPrice, setExitPrice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadPositions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<PaperPosition[]>('/paper/positions');
      setPositions(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load positions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPositions();
  }, [loadPositions]);

  const openPositions = positions.filter((p) => p.isOpen);
  const closedPositions = positions.filter((p) => !p.isOpen);

  const handleMarkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!markTarget) return;
    setSubmitting(true);
    try {
      await apiClient.patch(`/paper/positions/${markTarget.id}/mark`, {
        lastPrice: Number(markLtp),
        stopLossPrice: markSl.trim() ? Number(markSl) : null,
        targetPrice: markTp.trim() ? Number(markTp) : null,
      });
      notify({ title: 'Paper position updated', variant: 'success' });
      setMarkTarget(null);
      await loadPositions();
    } catch (err) {
      notify({
        title: 'Update failed',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closeTarget) return;
    setSubmitting(true);
    try {
      await apiClient.post(`/paper/positions/${closeTarget.id}/close`, {
        exitPrice: Number(exitPrice),
      });
      notify({ title: `Closed ${closeTarget.symbol}`, variant: 'success' });
      setCloseTarget(null);
      await loadPositions();
    } catch (err) {
      notify({
        title: 'Close failed',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openCols: ColumnDef<PaperPosition>[] = [
    {
      key: 'symbol',
      header: 'Symbol',
      render: (r) => (
        <div>
          <div className="font-semibold text-slate-900">{r.symbol}</div>
          <div className="text-[10px] text-slate-400">
            {r.exchange} • {r.instrumentType}
          </div>
        </div>
      ),
    },
    {
      key: 'side',
      header: 'Side / Qty',
      render: (r) => (
        <span className={`font-semibold ${r.side === 'BUY' ? 'text-emerald-600' : 'text-rose-600'}`}>
          {r.side} {r.quantity}
        </span>
      ),
    },
    { key: 'avg', header: 'Avg Price', align: 'right', render: (r) => formatINR(r.averagePrice) },
    { key: 'ltp', header: 'Sim LTP', align: 'right', render: (r) => formatINR(r.lastPrice) },
    {
      key: 'sl_tp',
      header: 'SL / Target',
      align: 'right',
      render: (r) => `${formatINR(r.stopLossPrice)} / ${formatINR(r.targetPrice)}`,
    },
    {
      key: 'mtm',
      header: 'Unrealized MTM',
      align: 'right',
      render: (r) => (
        <span className={`font-semibold ${r.unrealizedPnl >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
          {formatINR(r.unrealizedPnl)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setMarkTarget(r);
              setMarkLtp(String(r.lastPrice));
              setMarkSl(r.stopLossPrice !== null ? String(r.stopLossPrice) : '');
              setMarkTp(r.targetPrice !== null ? String(r.targetPrice) : '');
            }}
          >
            Mark LTP
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              setCloseTarget(r);
              setExitPrice(String(r.lastPrice));
            }}
          >
            Close
          </Button>
        </div>
      ),
    },
  ];

  const closedCols: ColumnDef<PaperPosition>[] = [
    { key: 'symbol', header: 'Symbol', render: (r) => <span className="font-medium">{r.symbol}</span> },
    { key: 'side', header: 'Side / Qty', render: (r) => `${r.side} ${r.quantity}` },
    { key: 'entry', header: 'Entry', align: 'right', render: (r) => formatINR(r.averagePrice) },
    { key: 'exit', header: 'Exit', align: 'right', render: (r) => formatINR(r.lastPrice) },
    {
      key: 'pnl',
      header: 'Realized P&L',
      align: 'right',
      render: (r) => (
        <span className={`font-semibold ${r.realizedPnl >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
          {formatINR(r.realizedPnl)}
        </span>
      ),
    },
    {
      key: 'closedAt',
      header: 'Closed (IST)',
      render: (r) => <span className="font-mono-nums text-[11px]">{formatISTDateTime(r.closedAt)}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 uppercase">
              Paper Positions
            </h1>
            <Badge variant="success">Paper Mode Only</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Track open simulated positions, update mark-to-market LTP, and realize paper P&amp;L.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void loadPositions()} disabled={loading}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
          {error}
        </div>
      )}

      <Card title={`Open Paper Positions (${openPositions.length})`}>
        <DataTable
          columns={openCols}
          data={openPositions}
          rowKey={(r) => r.id}
          emptyMessage="No open paper positions."
        />
      </Card>

      <Card title={`Closed Paper Positions (${closedPositions.length})`}>
        <DataTable
          columns={closedCols}
          data={closedPositions}
          rowKey={(r) => r.id}
          emptyMessage="No closed paper positions yet."
        />
      </Card>

      <Modal
        open={Boolean(markTarget)}
        onClose={() => setMarkTarget(null)}
        title={`Update Sim LTP — ${markTarget?.symbol ?? ''}`}
      >
        <form onSubmit={handleMarkSubmit} className="space-y-3">
          <Input
            label="Simulated Last Traded Price (₹)"
            type="number"
            step="0.05"
            value={markLtp}
            onChange={(e) => setMarkLtp(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Stop Loss (₹)"
              type="number"
              step="0.05"
              value={markSl}
              onChange={(e) => setMarkSl(e.target.value)}
            />
            <Input
              label="Target (₹)"
              type="number"
              step="0.05"
              value={markTp}
              onChange={(e) => setMarkTp(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setMarkTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              Update Mark
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(closeTarget)}
        onClose={() => setCloseTarget(null)}
        title={`Close Paper Position — ${closeTarget?.symbol ?? ''}`}
      >
        <form onSubmit={handleCloseSubmit} className="space-y-3">
          <Input
            label="Paper Exit Price (₹)"
            type="number"
            step="0.05"
            value={exitPrice}
            onChange={(e) => setExitPrice(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCloseTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={submitting}>
              Confirm Close Position
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { Plus, ShieldAlert } from 'lucide-react';
import type { TradingRiskProfile } from '@ptrm/shared';
import { apiClient, ApiClientError } from '../lib/api';
import { formatINR } from '../lib/formatters';
import { useNotifications } from '../context/NotificationContext';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';

interface ProfileFormState {
  profileName: string;
  capitalAllocated: string;
  maxDailyLossPct: string;
  maxDailyLossAbs: string;
  maxRiskPerTradePct: string;
  maxOpenPositions: string;
  maxTradesPerDay: string;
  profitLockEnabled: boolean;
  profitLockTriggerPct: string;
  trailingDrawdownPct: string;
  isActive: boolean;
}

const EMPTY_FORM: ProfileFormState = {
  profileName: '',
  capitalAllocated: '',
  maxDailyLossPct: '',
  maxDailyLossAbs: '',
  maxRiskPerTradePct: '',
  maxOpenPositions: '',
  maxTradesPerDay: '',
  profitLockEnabled: false,
  profitLockTriggerPct: '',
  trailingDrawdownPct: '',
  isActive: true,
};

const toNullableNumber = (val: string): number | null => {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
};

export function RiskManagerPage() {
  const { notify } = useNotifications();
  const [profiles, setProfiles] = useState<TradingRiskProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProfileFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiClient.get<TradingRiskProfile[]>('/settings/risk-profiles');
      setProfiles(data);
    } catch (err) {
      setLoadError(err instanceof ApiClientError ? err.message : 'Failed to load risk profiles');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (p: TradingRiskProfile) => {
    setEditingId(p.id);
    setForm({
      profileName: p.profileName,
      capitalAllocated: p.capitalAllocated !== null ? String(p.capitalAllocated) : '',
      maxDailyLossPct: p.maxDailyLossPct !== null ? String(p.maxDailyLossPct) : '',
      maxDailyLossAbs: p.maxDailyLossAbs !== null ? String(p.maxDailyLossAbs) : '',
      maxRiskPerTradePct: p.maxRiskPerTradePct !== null ? String(p.maxRiskPerTradePct) : '',
      maxOpenPositions: p.maxOpenPositions !== null ? String(p.maxOpenPositions) : '',
      maxTradesPerDay: p.maxTradesPerDay !== null ? String(p.maxTradesPerDay) : '',
      profitLockEnabled: p.profitLockEnabled,
      profitLockTriggerPct: p.profitLockTriggerPct !== null ? String(p.profitLockTriggerPct) : '',
      trailingDrawdownPct: p.trailingDrawdownPct !== null ? String(p.trailingDrawdownPct) : '',
      isActive: p.isActive,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        profileName: form.profileName.trim(),
        tradingMode: 'PAPER' as const,
        baseCurrency: 'INR',
        capitalAllocated: toNullableNumber(form.capitalAllocated),
        maxDailyLossPct: toNullableNumber(form.maxDailyLossPct),
        maxDailyLossAbs: toNullableNumber(form.maxDailyLossAbs),
        maxRiskPerTradePct: toNullableNumber(form.maxRiskPerTradePct),
        maxOpenPositions: toNullableNumber(form.maxOpenPositions),
        maxTradesPerDay: toNullableNumber(form.maxTradesPerDay),
        profitLockEnabled: form.profitLockEnabled,
        profitLockTriggerPct: toNullableNumber(form.profitLockTriggerPct),
        trailingDrawdownPct: toNullableNumber(form.trailingDrawdownPct),
        customRules: {},
        isActive: form.isActive,
      };

      if (editingId) {
        await apiClient.put(`/settings/risk-profiles/${editingId}`, payload);
        notify({ title: 'Risk profile updated', variant: 'success' });
      } else {
        await apiClient.post('/settings/risk-profiles', payload);
        notify({ title: 'Risk profile created', variant: 'success' });
      }
      setModalOpen(false);
      await loadProfiles();
    } catch (err) {
      notify({
        title: 'Failed to save risk profile',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnDef<TradingRiskProfile>[] = [
    {
      key: 'name',
      header: 'Profile',
      render: (r) => (
        <div>
          <div className="font-semibold text-slate-900">{r.profileName}</div>
          <div className="text-[11px] text-slate-500">Mode: {r.tradingMode}</div>
        </div>
      ),
    },
    {
      key: 'capital',
      header: 'Capital',
      align: 'right',
      render: (r) => formatINR(r.capitalAllocated),
    },
    {
      key: 'dailyLoss',
      header: 'Daily Loss Limit',
      align: 'right',
      render: (r) => {
        const parts: string[] = [];
        if (r.maxDailyLossPct !== null) parts.push(`${r.maxDailyLossPct}%`);
        if (r.maxDailyLossAbs !== null) parts.push(formatINR(r.maxDailyLossAbs));
        return parts.length > 0 ? parts.join(' / ') : 'Unset';
      },
    },
    {
      key: 'tradeRisk',
      header: 'Risk / Trade',
      align: 'right',
      render: (r) => (r.maxRiskPerTradePct !== null ? `${r.maxRiskPerTradePct}%` : 'Unset'),
    },
    {
      key: 'limits',
      header: 'Max Pos / Trades',
      align: 'right',
      render: (r) =>
        `${r.maxOpenPositions ?? '—'} / ${r.maxTradesPerDay ?? '—'}`,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Badge variant={r.isActive ? 'success' : 'neutral'}>
          {r.isActive ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <Button size="sm" variant="secondary" onClick={() => openEdit(r)}>
          Configure
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 uppercase">
              Risk Manager
            </h1>
            <Badge variant="success">Dynamic Backend Config</Badge>
            <Badge variant="info">Paper Only</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Configure personal capital, daily loss limits, and position caps. All enforcement runs
            on the independent backend Risk Engine.
          </p>
        </div>

        <Button onClick={openCreate}>
          <Plus className="h-3.5 w-3.5" />
          New Risk Profile
        </Button>
      </div>

      {loadError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
          {loadError}
        </div>
      )}

      <Card
        title="Configured Trading Risk Profiles"
        subtitle="No hardcoded capital, risk percentages, or trade counts. Leave fields blank if unset."
      >
        {loading ? (
          <div className="py-6 text-center text-xs text-slate-500">Loading risk profiles...</div>
        ) : (
          <DataTable
            columns={columns}
            data={profiles}
            rowKey={(r) => r.id}
            emptyMessage="No risk profiles configured yet. Create one to define your personal risk boundaries."
          />
        )}
      </Card>

      <Card title="Risk Engine Enforcement Scope">
        <div className="flex items-start gap-2.5 text-xs text-slate-600">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
          <p>
            The backend <code className="font-mono-nums font-semibold text-blue-700">DynamicRiskEngine</code>{' '}
            evaluates paper orders against your active Trading Plan and Risk Profile on the server
            before execution.
          </p>
        </div>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Risk Profile' : 'Create Risk Profile'}
      >
        <form onSubmit={handleSave} className="space-y-3">
          <Input
            label="Profile Name"
            value={form.profileName}
            onChange={(e) => setForm((f) => ({ ...f, profileName: e.target.value }))}
            placeholder="e.g. Intraday Options Conservative"
            required
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Allocated Capital (INR)"
              type="number"
              step="0.01"
              value={form.capitalAllocated}
              onChange={(e) => setForm((f) => ({ ...f, capitalAllocated: e.target.value }))}
              placeholder="Optional"
            />
            <Input
              label="Max Risk / Trade (%)"
              type="number"
              step="0.01"
              value={form.maxRiskPerTradePct}
              onChange={(e) => setForm((f) => ({ ...f, maxRiskPerTradePct: e.target.value }))}
              placeholder="Optional"
            />
            <Input
              label="Max Daily Loss (%)"
              type="number"
              step="0.01"
              value={form.maxDailyLossPct}
              onChange={(e) => setForm((f) => ({ ...f, maxDailyLossPct: e.target.value }))}
              placeholder="Optional"
            />
            <Input
              label="Max Daily Loss (INR)"
              type="number"
              step="0.01"
              value={form.maxDailyLossAbs}
              onChange={(e) => setForm((f) => ({ ...f, maxDailyLossAbs: e.target.value }))}
              placeholder="Optional"
            />
            <Input
              label="Max Open Positions"
              type="number"
              value={form.maxOpenPositions}
              onChange={(e) => setForm((f) => ({ ...f, maxOpenPositions: e.target.value }))}
              placeholder="Optional"
            />
            <Input
              label="Max Trades / Day"
              type="number"
              value={form.maxTradesPerDay}
              onChange={(e) => setForm((f) => ({ ...f, maxTradesPerDay: e.target.value }))}
              placeholder="Optional"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Set as active PAPER trading risk profile
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Profile'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

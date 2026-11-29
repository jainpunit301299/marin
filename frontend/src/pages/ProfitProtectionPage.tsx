import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { DailyRiskSnapshot, ProfitProtectionEvaluation, TradingRiskProfile } from '@ptrm/shared';
import { apiClient, ApiClientError } from '../lib/api';
import { formatINR } from '../lib/formatters';
import { useNotifications } from '../context/NotificationContext';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

interface RiskStatusResponse {
  profile: TradingRiskProfile | null;
  dailySnapshot: DailyRiskSnapshot;
  openPositionsCount: number;
  dailyLossCapAmount: number | null;
  profitProtection: ProfitProtectionEvaluation;
}

export function ProfitProtectionPage() {
  const { notify } = useNotifications();
  const [status, setStatus] = useState<RiskStatusResponse | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [triggerPct, setTriggerPct] = useState('');
  const [trailingPct, setTrailingPct] = useState('');
  const [saving, setSaving] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const data = await apiClient.get<RiskStatusResponse>('/risk/status');
      setStatus(data);
      if (data.profile) {
        setEnabled(data.profile.profitLockEnabled);
        setTriggerPct(
          data.profile.profitLockTriggerPct !== null ? String(data.profile.profitLockTriggerPct) : ''
        );
        setTrailingPct(
          data.profile.trailingDrawdownPct !== null ? String(data.profile.trailingDrawdownPct) : ''
        );
      }
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!status?.profile) return;
    setSaving(true);
    try {
      const p = status.profile;
      await apiClient.put(`/settings/risk-profiles/${p.id}`, {
        profileName: p.profileName,
        tradingMode: 'PAPER',
        baseCurrency: p.baseCurrency,
        capitalAllocated: p.capitalAllocated,
        maxDailyLossPct: p.maxDailyLossPct,
        maxDailyLossAbs: p.maxDailyLossAbs,
        maxRiskPerTradePct: p.maxRiskPerTradePct,
        maxOpenPositions: p.maxOpenPositions,
        maxTradesPerDay: p.maxTradesPerDay,
        profitLockEnabled: enabled,
        profitLockTriggerPct: triggerPct.trim() ? Number(triggerPct) : null,
        trailingDrawdownPct: trailingPct.trim() ? Number(trailingPct) : null,
        customRules: p.customRules,
        isActive: p.isActive,
      });
      notify({ title: 'Profit protection rules updated', variant: 'success' });
      await loadStatus();
    } catch (err) {
      notify({
        title: 'Failed to update rules',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 uppercase">
              Profit Protection
            </h1>
            <Badge variant={status?.profitProtection.triggered ? 'danger' : 'success'}>
              {status?.profitProtection.triggered ? 'Lock Triggered' : 'Active Module'}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Configure trailing intraday profit locks on your active Risk Profile to prevent giving
            back green sessions.
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Today's Profit Protection Telemetry">
          <div className="space-y-3 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Realized P&amp;L Today</span>
              <span className="font-mono-nums font-bold text-slate-900">
                {status ? formatINR(status.dailySnapshot.realizedPnl) : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Peak Realized P&amp;L Today</span>
              <span className="font-mono-nums font-bold text-emerald-600">
                {status ? formatINR(status.dailySnapshot.peakRealizedPnl) : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Lock Arming Threshold</span>
              <span className="font-mono-nums font-medium text-slate-700">
                {formatINR(status?.profitProtection.triggerThresholdAmount)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Trailing Floor</span>
              <span className="font-mono-nums font-semibold text-amber-600">
                {formatINR(status?.profitProtection.trailingFloorAmount)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Session Lock State</span>
              <Badge variant={status?.dailySnapshot.profitLockTriggered ? 'danger' : 'neutral'}>
                {status?.dailySnapshot.profitLockTriggered ? 'LOCKED' : 'OPEN'}
              </Badge>
            </div>
          </div>
        </Card>

        <Card title="Configure Active Profile Rules">
          {!status?.profile ? (
            <div className="py-6 text-xs text-slate-500">
              Create and activate a Risk Profile in <strong>Risk Manager</strong> first (with
              Allocated Capital set) to configure percentage-based profit protection.
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                Enable Profit Protection Lock on {status.profile.profileName}
              </label>

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Arm Trigger (% of Capital)"
                  type="number"
                  step="0.05"
                  value={triggerPct}
                  onChange={(e) => setTriggerPct(e.target.value)}
                  placeholder="e.g. 2.0"
                />
                <Input
                  label="Trailing Drawdown (% of Capital)"
                  type="number"
                  step="0.05"
                  value={trailingPct}
                  onChange={(e) => setTrailingPct(e.target.value)}
                  placeholder="e.g. 0.5"
                />
              </div>

              <div className="flex justify-end pt-1">
                <Button type="submit" disabled={saving}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {saving ? 'Saving...' : 'Save Protection Rules'}
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}

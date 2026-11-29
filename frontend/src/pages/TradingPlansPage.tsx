import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Info,
  Pencil,
  PlayCircle,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import type { MarketBias, PlanRiskBudgetSummary, TradingPlan } from '@ptrm/shared';
import { apiClient, ApiClientError } from '../lib/api';
import { formatINR } from '../lib/formatters';
import { useNotifications } from '../context/NotificationContext';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { TradingPlanBuilder } from '../components/plans/TradingPlanBuilder';

interface RiskStatusWithPlan {
  activePlan: TradingPlan | null;
  budgetSummary: PlanRiskBudgetSummary | null;
  weeklyRealizedPnl?: number;
  monthlyRealizedPnl?: number;
  weeklyLossLocked?: boolean;
  monthlyLossLocked?: boolean;
  dailySnapshot?: {
    dailyLossLocked: boolean;
    realizedPnl?: number;
    tradesCount?: number;
  };
}

type PlanFilterTab = 'ALL' | 'ACTIVE' | 'STANDBY' | 'ARCHIVED';

function formatLimitChip(mode: 'PERCENTAGE' | 'FIXED_AMOUNT', value: number): string {
  return mode === 'PERCENTAGE' ? `${value}%` : formatINR(value);
}

export function TradingPlansPage() {
  const { notify } = useNotifications();
  const [plans, setPlans] = useState<TradingPlan[]>([]);
  const [riskStatus, setRiskStatus] = useState<RiskStatusWithPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<TradingPlan | null>(null);
  const [duplicatePlan, setDuplicatePlan] = useState<TradingPlan | null>(null);
  const [startWithExample, setStartWithExample] = useState(false);

  const [statusFilter, setStatusFilter] = useState<PlanFilterTab>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [biasFilter, setBiasFilter] = useState<MarketBias | 'ALL'>('ALL');

  const loadPlans = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [planList, status] = await Promise.all([
        apiClient.get<TradingPlan[]>('/trading-plans'),
        apiClient.get<RiskStatusWithPlan>('/risk/status').catch(() => null),
      ]);
      setPlans(planList);
      setRiskStatus(status);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load trading plans');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const handleActivate = async (id: string) => {
    try {
      await apiClient.post(`/trading-plans/${id}/activate`);
      notify({ title: 'Trading plan activated', variant: 'success' });
      await loadPlans();
    } catch (err) {
      notify({
        title: 'Activation blocked by Risk Engine',
        description: err instanceof ApiClientError ? err.message : 'Cannot activate plan',
        variant: 'error',
      });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.delete(`/trading-plans/${id}`);
      notify({ title: 'Trading plan deleted', variant: 'info' });
      await loadPlans();
    } catch (err) {
      notify({
        title: 'Delete failed',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    }
  };

  const openBlankBuilder = () => {
    setEditingPlan(null);
    setDuplicatePlan(null);
    setStartWithExample(false);
    setBuilderOpen(true);
  };

  const openExampleBuilder = () => {
    setEditingPlan(null);
    setDuplicatePlan(null);
    setStartWithExample(true);
    setBuilderOpen(true);
  };

  const closeBuilder = () => {
    setBuilderOpen(false);
    setEditingPlan(null);
    setDuplicatePlan(null);
    setStartWithExample(false);
  };

  const activeCount = useMemo(() => plans.filter((p) => p.isActive).length, [plans]);
  const archivedCount = useMemo(
    () => plans.filter((p) => !p.isActive && p.status === 'ARCHIVED').length,
    [plans]
  );
  const standbyCount = useMemo(
    () => plans.filter((p) => !p.isActive && p.status !== 'ARCHIVED').length,
    [plans]
  );

  const totalCapitalStaged = useMemo(
    () => plans.reduce((acc, p) => acc + (p.config?.capitalRisk.tradingCapital ?? 0), 0),
    [plans]
  );

  const activePlan = riskStatus?.activePlan ?? plans.find((p) => p.isActive) ?? null;
  const activeCapital = activePlan?.config?.capitalRisk.tradingCapital ?? 0;
  const budget = riskStatus?.budgetSummary ?? null;

  const dailyRiskConsumed = budget ? budget.primaryConsumedRisk + budget.exploratoryConsumedRisk : 0;
  const dailyBudgetPct =
    budget && budget.dailyLossBudget > 0
      ? Math.min(100, Number(((dailyRiskConsumed / budget.dailyLossBudget) * 100).toFixed(1)))
      : 0;

  const hasAnyLock = Boolean(
    riskStatus?.dailySnapshot?.dailyLossLocked ||
      riskStatus?.weeklyLossLocked ||
      riskStatus?.monthlyLossLocked
  );

  const filteredPlans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return plans.filter((plan) => {
      if (statusFilter === 'ACTIVE' && !plan.isActive) return false;
      if (statusFilter === 'STANDBY' && (plan.isActive || plan.status === 'ARCHIVED')) return false;
      if (statusFilter === 'ARCHIVED' && (plan.isActive || plan.status !== 'ARCHIVED')) return false;
      if (biasFilter !== 'ALL' && plan.marketBias !== biasFilter) return false;
      if (q) {
        const hay = `${plan.title} ${plan.planType} ${plan.instruments.join(' ')} ${plan.rules.join(' ')} ${plan.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [plans, statusFilter, biasFilter, searchQuery]);

  if (builderOpen) {
    return (
      <div className="space-y-4">
        <TradingPlanBuilder
          initialPlan={editingPlan}
          duplicateFrom={duplicatePlan}
          startWithExample={startWithExample}
          onCancel={closeBuilder}
          onSaved={async () => {
            closeBuilder();
            await loadPlans();
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header Section */}
      <section className="flex flex-col justify-between gap-4 pb-1 md:flex-row md:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              TRADING PLAN BUILDER
            </h1>
            <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              RISK ENGINE INTEGRATED
            </span>
          </div>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">
            Create isolated trading plans with primary reserves, impulse guards, defined-risk
            spreads, and profit protection rules.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={openExampleBuilder}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition-all hover:border-slate-400 hover:bg-slate-50"
          >
            <Copy className="h-3.5 w-3.5 text-slate-500" />
            <span>Import Template</span>
          </button>
          <Button onClick={openBlankBuilder}>
            <Plus className="h-4 w-4" />
            <span>Build New Plan</span>
          </Button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
          {error}
        </div>
      )}

      {/* System Telemetry Risk Cards (4 Cards) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Capital Staged</span>
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-bold text-emerald-600">
              {activeCount} Active
            </span>
          </div>
          <div className="mt-2 font-mono-nums text-xl font-bold text-slate-900">
            {formatINR(totalCapitalStaged)}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              {activeCapital > 0 ? `${formatINR(activeCapital)} Live` : 'No Active Capital'}
            </span>
            <span className="font-medium text-slate-500">
              {plans.length} Plan{plans.length === 1 ? '' : 's'} Configured
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Active Enforced Plan</span>
            <span
              className={`h-2 w-2 rounded-full ${
                activePlan ? 'animate-ping bg-emerald-500' : 'bg-slate-300'
              }`}
            />
          </div>
          <div className="mt-2 truncate text-base font-bold text-slate-800">
            {activePlan?.title ?? 'None Enforced'}
          </div>
          <div
            className={`mt-1 flex items-center gap-1 text-[11px] font-medium ${
              activePlan ? 'text-emerald-600' : 'text-slate-400'
            }`}
          >
            <CheckCircle2 className="h-3 w-3 shrink-0" />
            <span>
              {activePlan ? 'Telemetry Guard Active' : 'Activate a plan to enforce rules'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Daily Risk Budget</span>
            <span className="font-mono-nums text-[11px] text-slate-600">
              {budget ? `Cap: -${formatINR(budget.dailyLossBudget)}` : 'No Cap'}
            </span>
          </div>
          <div
            className={`mt-2 font-mono-nums text-xl font-bold ${
              dailyBudgetPct >= 80
                ? 'text-rose-600'
                : dailyBudgetPct >= 50
                  ? 'text-amber-600'
                  : 'text-emerald-600'
            }`}
          >
            {budget ? `${dailyBudgetPct}% Used` : '—'}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-1.5 rounded-full transition-all duration-300 ${
                dailyBudgetPct >= 80
                  ? 'bg-rose-500'
                  : dailyBudgetPct >= 50
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
              }`}
              style={{ width: `${dailyBudgetPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Guardrail Compliance</span>
            <span className="text-[11px] font-medium text-blue-600">
              {budget ? 'Synced' : 'Standby'}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-base font-bold text-slate-800">
            {hasAnyLock ? (
              <>
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
                <span className="text-rose-700">Lock Triggered</span>
              </>
            ) : (
              <>
                <Check className="h-4 w-4 shrink-0 text-emerald-500" />
                <span>{activePlan ? '100% Rules Enforced' : 'Ready to Enforce'}</span>
              </>
            )}
          </div>
          <div className="mt-1 truncate text-[11px] text-slate-400">
            {budget
              ? `Primary Avail: ${formatINR(budget.primaryAvailableRisk)} • Open: ${formatINR(budget.currentOpenRisk)}`
              : 'Impulse & Floor Limits Configured'}
          </div>
        </div>
      </section>

      {/* Search & Filter Bar */}
      <section className="flex flex-col items-stretch justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center rounded-lg bg-slate-100 p-1 text-xs font-semibold text-slate-600 select-none">
          {(
            [
              ['ALL', `All Plans (${plans.length})`],
              ['ACTIVE', `Active (${activeCount})`],
              ['STANDBY', `Standby (${standbyCount})`],
              ['ARCHIVED', `Archived (${archivedCount})`],
            ] as Array<[PlanFilterTab, string]>
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setStatusFilter(tabKey)}
              className={`rounded-md px-3 py-1.5 transition-all ${
                statusFilter === tabKey
                  ? 'bg-white font-bold text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search strategy or rules..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-xs text-slate-900 transition-colors focus:border-blue-500 focus:bg-white focus:ring-1 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 border-l border-slate-200 pl-3 text-xs text-slate-500">
            <span className="font-medium text-slate-400">Regime:</span>
            <select
              aria-label="Filter by Market Bias"
              value={biasFilter}
              onChange={(e) => setBiasFilter(e.target.value as MarketBias | 'ALL')}
              className="cursor-pointer border-none bg-transparent py-1 pr-6 pl-1 text-xs font-semibold text-slate-700 focus:ring-0 focus:outline-none"
            >
              <option value="ALL">All Regimes</option>
              <option value="NEUTRAL">Neutral</option>
              <option value="BULLISH">Bullish</option>
              <option value="BEARISH">Bearish</option>
              <option value="VOLATILE">Volatile</option>
            </select>
          </div>
        </div>
      </section>

      {/* Plan Cards List */}
      {loading ? (
        <div className="py-10 text-center text-xs text-slate-500">Loading trading plans...</div>
      ) : plans.length === 0 ? (
        <Card>
          <div className="py-10 text-center text-xs text-slate-500">
            No trading plans created yet. Click <strong>Build New Plan</strong> to configure your
            capital, reserves, and risk rules.
          </div>
        </Card>
      ) : filteredPlans.length === 0 ? (
        <Card>
          <div className="py-10 text-center text-xs text-slate-500">
            No trading plans match the active filter criteria.
          </div>
        </Card>
      ) : (
        <section className="space-y-4">
          {filteredPlans.map((plan) => {
            const cfg = plan.config;
            const cr = cfg?.capitalRisk;
            const pp = cfg?.profitProtection;
            const guard = cfg?.counterDirectionalGuard;

            return (
              <article
                key={plan.id}
                className={`relative overflow-hidden rounded-xl bg-white transition-shadow hover:shadow-md ${
                  plan.isActive
                    ? 'border-2 border-emerald-500/80 shadow-sm'
                    : 'border border-slate-200 shadow-2xs'
                }`}
              >
                {plan.isActive && (
                  <div className="absolute top-0 bottom-0 left-0 w-1.5 bg-emerald-500" />
                )}

                <div className={`space-y-5 p-6 ${plan.isActive ? 'pl-7' : ''}`}>
                  {/* Header Row: Title & Action Controls */}
                  <div className="flex flex-col justify-between gap-4 pb-1 lg:flex-row lg:items-center">
                    <div>
                      <div className="mb-1.5 flex flex-wrap items-center gap-2">
                        {plan.isActive ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-600" />
                            ACTIVE &amp; ENFORCED
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                            {plan.status === 'ARCHIVED' ? 'ARCHIVED' : 'STANDBY (READY)'}
                          </span>
                        )}

                        <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          {plan.planType}
                        </span>
                        <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono-nums text-[11px] font-semibold text-slate-600">
                          {plan.planDate}
                        </span>
                        <Badge
                          variant={
                            plan.marketBias === 'BULLISH'
                              ? 'success'
                              : plan.marketBias === 'BEARISH'
                                ? 'danger'
                                : plan.marketBias === 'VOLATILE'
                                  ? 'warning'
                                  : 'info'
                          }
                        >
                          BIAS: {plan.marketBias}
                        </Badge>
                        {plan.isActive && riskStatus?.dailySnapshot?.dailyLossLocked && (
                          <Badge variant="danger">DAILY LOCK</Badge>
                        )}
                        {plan.isActive && riskStatus?.weeklyLossLocked && (
                          <Badge variant="danger">WEEKLY LOCK</Badge>
                        )}
                        {plan.isActive && riskStatus?.monthlyLossLocked && (
                          <Badge variant="danger">MONTHLY LOCK</Badge>
                        )}
                      </div>

                      <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold tracking-tight text-slate-900">
                        <span>{plan.title}</span>
                        <span className="font-mono-nums text-xs font-medium text-slate-400">
                          · {plan.planType} · v{plan.version}
                        </span>
                      </h2>

                      <div className="mt-0.5 text-xs font-medium text-slate-500">
                        Execution Bias:{' '}
                        <span className="font-bold text-slate-700">{plan.marketBias}</span> ·
                        Instruments:{' '}
                        <span className="text-slate-700">
                          {plan.instruments.length > 0 ? plan.instruments.join(', ') : 'Any'}
                        </span>
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="flex shrink-0 items-center gap-2">
                      {!plan.isActive && (
                        <Button size="sm" onClick={() => void handleActivate(plan.id)}>
                          <PlayCircle className="h-3.5 w-3.5" />
                          <span>Activate</span>
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setEditingPlan(plan);
                          setDuplicatePlan(null);
                          setStartWithExample(false);
                          setBuilderOpen(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5 text-slate-500" />
                        <span>Configure</span>
                      </Button>
                      <button
                        type="button"
                        title="Duplicate Plan"
                        aria-label={`Duplicate ${plan.title}`}
                        onClick={() => {
                          setEditingPlan(null);
                          setDuplicatePlan(plan);
                          setStartWithExample(false);
                          setBuilderOpen(true);
                        }}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                      {!plan.isActive && (
                        <button
                          type="button"
                          title="Delete Plan"
                          aria-label="Delete plan"
                          onClick={() => void handleDelete(plan.id)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-400 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quantitative Parameters Bar */}
                  {cfg && cr ? (
                    <>
                      <div className="grid grid-cols-1 gap-6 rounded-xl border border-slate-200 bg-slate-50/90 p-4 md:grid-cols-3">
                        <div className="space-y-1">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Assigned Capital Limit
                          </div>
                          <div className="font-mono-nums text-xl font-bold text-slate-900">
                            {formatINR(cr.tradingCapital)}
                          </div>
                          <div className="text-[11px] font-medium text-slate-500">
                            Risk/Trade:{' '}
                            <span className="font-bold text-slate-700">
                              {formatLimitChip(cr.riskPerTradeMode, cr.riskPerTradeValue)}
                            </span>{' '}
                            · Max Open Risk:{' '}
                            <span className="font-bold text-slate-700">
                              {formatLimitChip(cr.maxTotalOpenRiskMode, cr.maxTotalOpenRiskValue)}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-1 md:border-l md:border-slate-200 md:pl-6">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Permitted Mode &amp; Session
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center rounded bg-blue-100 px-2 py-0.5 text-xs font-extrabold text-blue-800">
                              {cfg.tradingModes.allowedMode}
                            </span>
                            <span className="text-xs font-semibold text-slate-600">
                              ({cr.capitalMode})
                            </span>
                          </div>
                          <div className="text-[11px] font-medium text-slate-500">
                            Window: {cr.session.startTime}–{cr.session.endTime} IST
                            {cr.session.enforceSessionWindow ? ' (Enforced)' : ' (Advisory)'}
                          </div>
                        </div>

                        <div className="space-y-1 md:border-l md:border-slate-200 md:pl-6">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Daily Trade Throttle
                          </div>
                          <div className="flex items-baseline gap-2">
                            <span className="font-mono-nums text-xl font-bold text-slate-900">
                              {cr.maxTradesPerDay}
                            </span>
                            <span className="text-xs font-semibold text-slate-500">
                              trades maximum
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Max Open Pos: <strong>{cr.maxOpenPositions ?? '—'}</strong> · Max Consec. Loss:{' '}
                            <strong>{cr.maxConsecutiveLosses ?? '—'}</strong>
                          </div>
                        </div>
                      </div>

                      {/* Guardrails & Protection Micro-badges Row */}
                      <div className="grid grid-cols-1 gap-3 pt-1 text-xs sm:grid-cols-3">
                        <div className="flex items-center gap-2 rounded-lg border border-emerald-200/70 bg-emerald-50/60 p-2.5">
                          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                          <div className="leading-tight">
                            <span className="font-bold text-emerald-900">Profit Protection:</span>{' '}
                            <span className="text-emerald-700">
                              {pp?.enabled
                                ? pp.stepwiseLocks.length > 0
                                  ? `Stepwise (${pp.stepwiseLocks.length} tiers)`
                                  : pp.peakProfitLockPct !== null
                                    ? `Lock ${pp.peakProfitLockPct}% @ ${pp.activationThresholdValue ?? '—'}${pp.activationThresholdMode === 'PERCENTAGE' ? '%' : '₹'}`
                                    : 'Enabled'
                                : 'Disabled'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 rounded-lg border border-rose-200/70 bg-rose-50/60 p-2.5">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                          <div className="leading-tight">
                            <span className="font-bold text-rose-900">Loss Caps (D/W/M):</span>{' '}
                            <span className="font-mono-nums text-rose-700">
                              {formatLimitChip(cr.dailyMaxLossMode, cr.dailyMaxLossValue)} /{' '}
                              {cr.weeklyMaxLossValue !== null && cr.weeklyMaxLossValue !== undefined
                                ? formatLimitChip(
                                    cr.weeklyMaxLossMode ?? 'PERCENTAGE',
                                    cr.weeklyMaxLossValue
                                  )
                                : cr.weeklyMaxLossAmount !== null
                                  ? formatINR(cr.weeklyMaxLossAmount)
                                  : '—'}{' '}
                              /{' '}
                              {cr.monthlyMaxLossValue !== null && cr.monthlyMaxLossValue !== undefined
                                ? formatLimitChip(
                                    cr.monthlyMaxLossMode ?? 'PERCENTAGE',
                                    cr.monthlyMaxLossValue
                                  )
                                : cr.monthlyMaxLossAmount !== null
                                  ? formatINR(cr.monthlyMaxLossAmount)
                                  : '—'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 rounded-lg border border-blue-200/70 bg-blue-50/60 p-2.5">
                          <Zap className="h-4 w-4 shrink-0 text-blue-600" />
                          <div className="leading-tight">
                            <span className="font-bold text-blue-900">Impulse Guard:</span>{' '}
                            <span className="text-blue-700">
                              {guard?.enabled
                                ? `${guard.consecutiveLossThreshold} Loss = ${guard.cooldownMinutesAfterLoss}m Cooldown`
                                : 'Disabled'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
                      Legacy plan without full risk config — click <strong>Configure</strong> to
                      complete.
                    </div>
                  )}

                  {/* Card Telemetry Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
                    {plan.isActive && budget && riskStatus ? (
                      <>
                        <div className="flex flex-wrap items-center gap-4">
                          <span>
                            Primary Reserve:{' '}
                            <span className="font-mono-nums font-bold text-emerald-600">
                              {formatINR(budget.primaryAvailableRisk)}
                            </span>{' '}
                            / {formatINR(budget.primaryReservedBudget)}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span>
                            Open Risk:{' '}
                            <span className="font-mono-nums font-semibold text-slate-800">
                              {formatINR(budget.currentOpenRisk)}
                            </span>{' '}
                            / {formatINR(budget.maxTotalOpenRiskAmount)}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span>
                            W / M P&amp;L:{' '}
                            <span className="font-mono-nums font-semibold text-slate-800">
                              {formatINR(riskStatus.weeklyRealizedPnl ?? 0)} /{' '}
                              {formatINR(riskStatus.monthlyRealizedPnl ?? 0)}
                            </span>
                          </span>
                        </div>
                        <Link
                          to="/risk-manager"
                          className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700"
                        >
                          <span>Inspect Risk Console</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Link>
                      </>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <span>
                            {plan.rules.length} Rule{plan.rules.length === 1 ? '' : 's'}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span>Mode: {cfg?.tradingModes.allowedMode ?? 'Unconfigured'}</span>
                        </div>
                        <span className="text-[11px] text-slate-400">
                          Click Configure to edit parameters or Activate to enforce
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Bottom Engine Compliance Notice */}
      <footer className="pt-2 pb-4">
        <div className="flex items-start gap-3.5 rounded-xl border border-blue-200/80 bg-blue-50/60 p-4">
          <div className="mt-0.5 shrink-0 rounded bg-blue-600 p-1 text-white">
            <Info className="h-4 w-4" />
          </div>
          <div className="text-xs leading-relaxed text-slate-600">
            <span className="font-bold text-slate-900">Enforcement Engine Active:</span> Only one
            plan can be strictly{' '}
            <span className="font-semibold text-slate-800">Active &amp; Enforced</span> at any
            given time in the Paper Execution Sandbox. Capital, Daily/Weekly/Monthly caps, Primary
            Reserve, and Impulse Guard constraints can be reviewed in the{' '}
            <Link
              to="/risk-manager"
              className="font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800"
            >
              Risk Manager Console
            </Link>
            .
          </div>
        </div>
      </footer>
    </div>
  );
}

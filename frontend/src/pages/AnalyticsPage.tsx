import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, SlidersHorizontal, RotateCcw, AlertTriangle } from 'lucide-react';
import type {
  AdaptiveRiskMode,
  AdaptiveRiskSettings,
  AdvancedAnalyticsReport,
  AnalyticsDimensionRow,
  AnalyticsFilterQuery,
  AnalyticsTradeRow,
  PersonalPerformanceReport,
  RecommendationOutcomesSummary,
  StrategyType,
  TradeClassification,
  TradeDrillDownDetail,
  TradingPlan,
} from '@ptrm/shared';
import { apiClient, ApiClientError } from '../lib/api';
import { formatINR, formatISTDateTime } from '../lib/formatters';
import { useNotifications } from '../context/NotificationContext';
import { Card } from '../components/ui/Card';
import { Badge, type BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { ChartContainer } from '../components/ui/ChartContainer';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';

type AnalyticsTab = 'overview' | 'breakdowns' | 'drawdown' | 'adaptive';

function EquitySvg({ points }: { points: Array<{ label: string; value: number }> }) {
  if (points.length === 0) return null;
  const vals = [0, ...points.map((p) => p.value)];
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const w = 640;
  const h = 180;
  const pad = 16;

  const coords = vals.map((v, i) => {
    const x = pad + (i / Math.max(1, vals.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const last = vals[vals.length - 1] ?? 0;
  const stroke = last >= 0 ? '#059669' : '#e11d48';
  const zeroY = h - pad - ((0 - min) / span) * (h - pad * 2);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-full w-full">
      <line x1={pad} y1={zeroY} x2={w - pad} y2={zeroY} stroke="#cbd5e1" strokeDasharray="4 4" />
      <polyline fill="none" stroke={stroke} strokeWidth="2.2" points={coords.join(' ')} />
    </svg>
  );
}

const RELIABILITY_BADGE: Record<string, BadgeVariant> = {
  INSUFFICIENT_SAMPLE: 'danger',
  LOW_CONFIDENCE: 'warning',
  MODERATE_CONFIDENCE: 'info',
  ESTABLISHED: 'success',
};

export function AnalyticsPage() {
  const { notify } = useNotifications();
  const [tab, setTab] = useState<AnalyticsTab>('overview');
  const [report, setReport] = useState<AdvancedAnalyticsReport | null>(null);
  const [plans, setPlans] = useState<TradingPlan[]>([]);
  const [settings, setSettings] = useState<AdaptiveRiskSettings | null>(null);
  const [perfReport, setPerfReport] = useState<PersonalPerformanceReport | null>(null);
  const [outcomes, setOutcomes] = useState<RecommendationOutcomesSummary | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [tradingPlanId, setTradingPlanId] = useState('');
  const [strategyType, setStrategyType] = useState('');
  const [tradeClassification, setTradeClassification] = useState('');
  const [modeCategory, setModeCategory] = useState('');
  const [direction, setDirection] = useState('');
  const [outcome, setOutcome] = useState('');
  const [riskModeFilter, setRiskModeFilter] = useState('');
  const [drillFilterIds, setDrillFilterIds] = useState<string[] | null>(null);

  // Trade Drill-Down modal
  const [drillDetail, setDrillDetail] = useState<TradeDrillDownDetail | null>(null);

  // Adaptive calibration form
  const [riskMode, setRiskMode] = useState<AdaptiveRiskMode>('BALANCED');
  const [minSample, setMinSample] = useState('20');
  const [minRr, setMinRr] = useState('1.5');
  const [customMult, setCustomMult] = useState('1.0');
  const [drawdownThresh, setDrawdownThresh] = useState('50');
  const [savingSettings, setSavingSettings] = useState(false);

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    if (fromDate) params.set('fromDate', fromDate);
    if (toDate) params.set('toDate', toDate);
    if (tradingPlanId) params.set('tradingPlanId', tradingPlanId);
    if (strategyType) params.set('strategyType', strategyType);
    if (tradeClassification) params.set('tradeClassification', tradeClassification);
    if (modeCategory) params.set('modeCategory', modeCategory);
    if (direction) params.set('direction', direction);
    if (outcome) params.set('outcome', outcome);
    if (riskModeFilter) params.set('riskMode', riskModeFilter);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [
    fromDate,
    toDate,
    tradingPlanId,
    strategyType,
    tradeClassification,
    modeCategory,
    direction,
    outcome,
    riskModeFilter,
  ]);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const [rep, plns, s, p, o] = await Promise.all([
        apiClient.get<AdvancedAnalyticsReport>(`/analytics/report${buildQueryString()}`),
        apiClient.get<TradingPlan[]>('/trading-plans').catch(() => [] as TradingPlan[]),
        apiClient.get<AdaptiveRiskSettings>('/adaptive/settings'),
        apiClient.get<PersonalPerformanceReport>('/adaptive/performance'),
        apiClient.get<RecommendationOutcomesSummary>('/adaptive/outcomes'),
      ]);
      setReport(rep);
      setPlans(plns);
      setSettings(s);
      setPerfReport(p);
      setOutcomes(o);
      setRiskMode(s.riskMode);
      setMinSample(String(s.minReliableSampleSize));
      setMinRr(String(s.minRequiredRrDefault));
      setCustomMult(String(s.customRiskMultiplier));
      setDrawdownThresh(String(s.reduceSizeDrawdownPct));
    } catch {
      // Handled gracefully when DB is offline
    } finally {
      setLoading(false);
    }
  }, [buildQueryString]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleResetFilters = () => {
    setFromDate('');
    setToDate('');
    setTradingPlanId('');
    setStrategyType('');
    setTradeClassification('');
    setModeCategory('');
    setDirection('');
    setOutcome('');
    setRiskModeFilter('');
    setDrillFilterIds(null);
  };

  const openTradeDrillDown = async (tradeId: string) => {
    try {
      const detail = await apiClient.get<TradeDrillDownDetail>(`/analytics/trades/${tradeId}`);
      setDrillDetail(detail);
    } catch (err) {
      notify({
        title: 'Unable to load trade detail',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    try {
      await apiClient.put('/adaptive/settings', {
        riskMode,
        minReliableSampleSize: Number(minSample) || 20,
        minRequiredRrDefault: Number(minRr) || 1.5,
        customRiskMultiplier: Number(customMult) || 1.0,
        reduceSizeDrawdownPct: Number(drawdownThresh) || 50,
        scalingRules: settings.scalingRules,
      });
      notify({ title: 'Adaptive risk calibration saved', variant: 'success' });
      await loadAnalytics();
    } catch (err) {
      notify({
        title: 'Save failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to save settings',
        variant: 'error',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const dimColumns: ColumnDef<AnalyticsDimensionRow>[] = [
    {
      key: 'label',
      header: 'Category',
      render: (r) => (
        <button
          type="button"
          onClick={() => {
            setDrillFilterIds(r.tradeIds);
            setTab('overview');
          }}
          className="text-left font-semibold text-blue-600 hover:underline"
        >
          {r.label}
        </button>
      ),
    },
    { key: 'trades', header: 'Trades', align: 'right', render: (r) => r.tradesCount },
    {
      key: 'wr',
      header: 'Win %',
      align: 'right',
      render: (r) => (r.winRatePct !== null ? `${r.winRatePct}%` : '—'),
    },
    {
      key: 'exp',
      header: 'Expectancy',
      align: 'right',
      render: (r) => formatINR(r.expectancy),
    },
    {
      key: 'pf',
      header: 'PF',
      align: 'right',
      render: (r) => (r.profitFactor !== null ? r.profitFactor.toFixed(2) : '—'),
    },
    {
      key: 'avgR',
      header: 'Avg R',
      align: 'right',
      render: (r) => (r.avgRMultiple !== null ? `${r.avgRMultiple}R` : '—'),
    },
    { key: 'costs', header: 'Costs', align: 'right', render: (r) => formatINR(r.totalCosts) },
    {
      key: 'net',
      header: 'Net P&L',
      align: 'right',
      render: (r) => (
        <span className={r.netPnl >= 0 ? 'font-semibold text-emerald-600' : 'font-semibold text-rose-600'}>
          {formatINR(r.netPnl)}
        </span>
      ),
    },
  ];

  const tradeColumns: ColumnDef<AnalyticsTradeRow>[] = [
    {
      key: 'closed',
      header: 'Closed (IST)',
      render: (r) => (
        <span className="font-mono-nums text-[11px]">{formatISTDateTime(r.closedAt)}</span>
      ),
    },
    {
      key: 'symbol',
      header: 'Instrument / Setup',
      render: (r) => (
        <button
          type="button"
          onClick={() => void openTradeDrillDown(r.id)}
          className="text-left hover:underline"
        >
          <div className="font-semibold text-blue-600">{r.symbol}</div>
          <div className="text-[10px] text-slate-500">
            {r.strategyType} • {r.tradeClassification}
            {r.setupTag ? ` • ${r.setupTag}` : ''}
          </div>
        </button>
      ),
    },
    {
      key: 'rr',
      header: 'Plan / Act RR',
      align: 'right',
      render: (r) =>
        `${r.plannedRr !== null ? `${r.plannedRr}R` : '—'} / ${r.actualRr !== null ? `${r.actualRr}R` : '—'}`,
    },
    {
      key: 'disc',
      header: 'SL / Target',
      render: (r) => (
        <div className="text-[10px]">
          <div>{r.slDiscipline}</div>
          <div className="text-slate-500">{r.targetOutcome}</div>
        </div>
      ),
    },
    {
      key: 'costs',
      header: 'Costs',
      align: 'right',
      render: (r) => formatINR(r.tradingCosts),
    },
    {
      key: 'net',
      header: 'Net P&L',
      align: 'right',
      render: (r) => (
        <span className={r.netPnl >= 0 ? 'font-semibold text-emerald-600' : 'font-semibold text-rose-600'}>
          {formatINR(r.netPnl)}
        </span>
      ),
    },
  ];

  const k = report?.kpis;
  const visibleTrades =
    drillFilterIds && report
      ? report.trades.filter((t) => drillFilterIds.includes(t.id))
      : (report?.trades ?? []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Advanced Trading Analytics
            </h1>
            <Badge variant="success">Real Persisted Data</Badge>
            <Badge variant="info">Paper Mode</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Closed vs open metrics, 15-dimension breakdowns, drawdown/giveback analysis, and
            trade-by-trade drill-down.
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={() => void loadAnalytics()} disabled={loading}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {perfReport?.overall.reliabilityWarning && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <strong>Statistical Sample Warning:</strong> {perfReport.overall.reliabilityWarning}
          </div>
        </div>
      )}

      {/* Common Filters */}
      <Card
        title="Analytics Filters"
        actions={
          <Button size="sm" variant="ghost" onClick={handleResetFilters}>
            <RotateCcw className="h-3 w-3" />
            Reset Filters
          </Button>
        }
      >
        <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          <Input
            label="From Date"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
          <Input
            label="To Date"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
          <Select
            label="Trading Plan"
            value={tradingPlanId}
            onChange={(e) => setTradingPlanId(e.target.value)}
          >
            <option value="">All Plans</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>
          <Select
            label="Strategy"
            value={strategyType}
            onChange={(e) => setStrategyType(e.target.value as StrategyType | '')}
          >
            <option value="">All Strategies</option>
            <option value="OPTIONS_BUYING">Options Buying</option>
            <option value="BULL_CALL_SPREAD">Bull Call Spread</option>
            <option value="BEAR_CALL_SPREAD">Bear Call Spread</option>
            <option value="BULL_PUT_SPREAD">Bull Put Spread</option>
            <option value="BEAR_PUT_SPREAD">Bear Put Spread</option>
          </Select>
          <Select
            label="Classification"
            value={tradeClassification}
            onChange={(e) => setTradeClassification(e.target.value as TradeClassification | '')}
          >
            <option value="">All Classifications</option>
            <option value="PRIMARY_SETUP">PRIMARY_SETUP</option>
            <option value="COUNTER_DIRECTIONAL">COUNTER_DIRECTIONAL</option>
            <option value="EXPERIMENTAL">EXPERIMENTAL</option>
          </Select>
          <Select
            label="Buying vs Selling"
            value={modeCategory}
            onChange={(e) => setModeCategory(e.target.value)}
          >
            <option value="">Both</option>
            <option value="OPTIONS_BUYING">Options Buying</option>
            <option value="DEFINED_RISK_SELLING">Defined-Risk Selling</option>
          </Select>
          <Select
            label="Direction"
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
          >
            <option value="">Bullish & Bearish</option>
            <option value="BULLISH">Bullish</option>
            <option value="BEARISH">Bearish</option>
          </Select>
          <Select label="Outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
            <option value="">All Outcomes</option>
            <option value="WIN">Winners Only</option>
            <option value="LOSS">Losers Only</option>
          </Select>
          <Select
            label="Risk Mode"
            value={riskModeFilter}
            onChange={(e) => setRiskModeFilter(e.target.value)}
          >
            <option value="">All Risk Modes</option>
            <option value="CONSERVATIVE">CONSERVATIVE</option>
            <option value="BALANCED">BALANCED</option>
            <option value="AGGRESSIVE">AGGRESSIVE</option>
            <option value="CUSTOM">CUSTOM</option>
          </Select>
        </div>
      </Card>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xs">
        {(
          [
            ['overview', 'Performance & Trade Ledger'],
            ['breakdowns', 'Dimensional Breakdowns'],
            ['drawdown', 'Drawdown & Profit Giveback'],
            ['adaptive', 'Adaptive RR Calibration & Outcomes'],
          ] as Array<[AnalyticsTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              tab === id
                ? 'border border-blue-200 bg-blue-50 font-semibold text-blue-700'
                : 'border border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card title="Closed / Open Trades">
          <div className="font-mono-nums text-base font-bold text-slate-900">
            {k?.closedTradesCount ?? 0} closed / {k?.openTradesCount ?? 0} open
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {k?.winningTrades ?? 0}W • {k?.losingTrades ?? 0}L • Win{' '}
            {k?.winRatePct !== null && k?.winRatePct !== undefined ? `${k.winRatePct}%` : '—'}
          </div>
        </Card>
        <Card title="Net Realized / Open MTM">
          <div
            className={`font-mono-nums text-base font-bold ${
              (k?.netRealizedPnl ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'
            }`}
          >
            {formatINR(k?.netRealizedPnl)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Open MTM: {formatINR(k?.unrealizedOpenPnl)} • Costs: {formatINR(k?.totalTradingCosts)}
          </div>
        </Card>
        <Card title="Expectancy & Profit Factor">
          <div className="font-mono-nums text-base font-bold text-slate-900">
            {formatINR(k?.expectancyPerTrade)} / PF{' '}
            {k?.profitFactor !== null && k?.profitFactor !== undefined
              ? k.profitFactor.toFixed(2)
              : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Avg Win {formatINR(k?.avgProfitPerWin)} • Avg Loss {formatINR(k?.avgLossPerLoss)}
          </div>
        </Card>
        <Card title="Planned vs Actual RR">
          <div className="font-mono-nums text-base font-bold text-slate-900">
            {k?.plannedAverageRr !== null && k?.plannedAverageRr !== undefined
              ? `${k.plannedAverageRr}R`
              : '—'}{' '}
            /{' '}
            {k?.actualAverageRr !== null && k?.actualAverageRr !== undefined
              ? `${k.actualAverageRr}R`
              : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Avg R-Multiple:{' '}
            {k?.avgRMultiple !== null && k?.avgRMultiple !== undefined
              ? `${k.avgRMultiple}R`
              : '—'}{' '}
            • Avg Hold:{' '}
            {k?.avgHoldingDurationMinutes !== null && k?.avgHoldingDurationMinutes !== undefined
              ? `${k.avgHoldingDurationMinutes}m`
              : '—'}
          </div>
        </Card>
        <Card title="Drawdown & Streaks">
          <div className="font-mono-nums text-base font-bold text-rose-600">
            {formatINR(k?.maxDrawdown)}
            {k?.maxDrawdownPct !== null && k?.maxDrawdownPct !== undefined
              ? ` (${k.maxDrawdownPct}%)`
              : ''}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Max Win Streak: {k?.maxConsecutiveWins ?? 0} • Max Loss Streak:{' '}
            {k?.maxConsecutiveLosses ?? 0}
          </div>
        </Card>
      </div>

      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartContainer
              title="Realized Equity Curve (Per Trade)"
              isEmpty={!report || report.equityCurve.length === 0}
              emptyMessage="No closed paper trades match the active filters."
            >
              {report && (
                <EquitySvg
                  points={report.equityCurve.map((p) => ({
                    label: p.symbol,
                    value: p.cumulativePnl,
                  }))}
                />
              )}
            </ChartContainer>

            <ChartContainer
              title="Daily Equity Progression"
              isEmpty={!report || report.dailyEquityCurve.length === 0}
              emptyMessage="No daily equity points match the active filters."
            >
              {report && (
                <EquitySvg
                  points={report.dailyEquityCurve.map((d) => ({
                    label: d.date,
                    value: d.cumulativePnl,
                  }))}
                />
              )}
            </ChartContainer>
          </div>

          <Card
            title={`Closed Trades Ledger (${visibleTrades.length})`}
            subtitle="Click any trade symbol to open full Trade-by-Trade Drill-Down."
            actions={
              drillFilterIds && (
                <Button size="sm" variant="secondary" onClick={() => setDrillFilterIds(null)}>
                  Clear Breakdown Filter
                </Button>
              )
            }
          >
            <DataTable
              columns={tradeColumns}
              data={visibleTrades}
              rowKey={(r) => r.id}
              emptyMessage="No closed trades match the current filters."
            />
          </Card>
        </div>
      )}

      {tab === 'breakdowns' && report && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="1. Buying vs Defined-Risk Selling">
            <DataTable
              columns={dimColumns}
              data={report.breakdowns.buyingVsSelling}
              rowKey={(r) => r.key}
            />
          </Card>
          <Card title="2. Strategy-Wise Performance">
            <DataTable
              columns={dimColumns}
              data={report.breakdowns.byStrategy}
              rowKey={(r) => r.key}
            />
          </Card>
          <Card title="3. Classification (Primary vs Counter vs Experimental)">
            <DataTable
              columns={dimColumns}
              data={report.breakdowns.byClassification}
              rowKey={(r) => r.key}
            />
          </Card>
          <Card title="4. Bullish vs Bearish Trades">
            <DataTable
              columns={dimColumns}
              data={report.breakdowns.byDirection}
              rowKey={(r) => r.key}
            />
          </Card>
          <Card title="5. Day of Week Performance">
            <DataTable
              columns={dimColumns}
              data={report.breakdowns.byDayOfWeek}
              rowKey={(r) => r.key}
            />
          </Card>
          <Card title="6. Time / IST Session Performance">
            <DataTable
              columns={dimColumns}
              data={report.breakdowns.bySession}
              rowKey={(r) => r.key}
            />
          </Card>
          <Card title="7. Risk Mode Performance">
            <DataTable
              columns={dimColumns}
              data={report.breakdowns.byRiskMode}
              rowKey={(r) => r.key}
            />
          </Card>
          <Card title="8. Setup-Wise Performance">
            <DataTable
              columns={dimColumns}
              data={report.breakdowns.bySetup}
              rowKey={(r) => r.key}
              emptyMessage="Tag trades in Journal to view setup breakdown."
            />
          </Card>
          <Card title="9. Stop-Loss Discipline">
            <DataTable
              columns={dimColumns}
              data={report.breakdowns.slDiscipline}
              rowKey={(r) => r.key}
            />
          </Card>
          <Card title="10. Target Achievement & Premature Exits">
            <DataTable
              columns={dimColumns}
              data={report.breakdowns.targetAchievement}
              rowKey={(r) => r.key}
            />
          </Card>
        </div>
      )}

      {tab === 'drawdown' && report && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Profit Giveback & Protection Impact">
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Trades with Target/Peak Data</span>
                  <span className="font-mono-nums font-medium text-slate-900">
                    {report.giveback.tradesWithGivebackData}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Recorded Target Profit Potential</span>
                  <span className="font-mono-nums font-semibold text-emerald-600">
                    {formatINR(report.giveback.totalPeakUnrealizedProfit)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Actual Booked Net Profit</span>
                  <span className="font-mono-nums font-semibold text-slate-900">
                    {formatINR(report.giveback.totalActualBookedProfit)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Estimated Profit Giveback</span>
                  <span className="font-mono-nums font-semibold text-amber-600">
                    {formatINR(report.giveback.totalGivebackAmount)} (
                    {report.giveback.avgGivebackPct !== null
                      ? `${report.giveback.avgGivebackPct}%`
                      : '—'}
                    )
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Profit Protection Trigger Events</span>
                  <span className="font-mono-nums font-medium text-slate-900">
                    {report.giveback.postProfitLockTriggersCount}
                  </span>
                </div>
                <p className="pt-2 text-[11px] text-slate-500">{report.giveback.methodologyNote}</p>
              </div>
            </Card>

            <Card title="Losing Streaks & Risk Violations">
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Losing Streaks</span>
                  <span className="font-mono-nums font-medium text-slate-900">
                    {report.breakdowns.lossRecoveryStats.totalLosingStreaks}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Max Consecutive Losses</span>
                  <span className="font-mono-nums font-semibold text-rose-600">
                    {report.breakdowns.lossRecoveryStats.maxLosingStreak}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Avg Trades to Recover Drawdown</span>
                  <span className="font-mono-nums font-medium text-slate-900">
                    {report.breakdowns.lossRecoveryStats.avgTradesToRecover ?? '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Risk Limit Violations / Blocks</span>
                  <span className="font-mono-nums font-semibold text-amber-600">
                    {report.breakdowns.ruleViolationsCount}
                  </span>
                </div>
              </div>
            </Card>
          </div>

          <Card title="Peak-to-Trough Drawdown & Recovery Periods">
            <DataTable
              columns={[
                { key: 'peak', header: 'Peak Date', render: (r) => r.peakDate },
                { key: 'trough', header: 'Trough Date', render: (r) => r.troughDate },
                {
                  key: 'rec',
                  header: 'Recovered Date',
                  render: (r) => r.recoveredDate ?? 'Unrecovered',
                },
                {
                  key: 'dd',
                  header: 'Max Drawdown',
                  align: 'right',
                  render: (r) => formatINR(r.maxDrawdownAmount),
                },
                {
                  key: 'trades',
                  header: 'Trades to Recover',
                  align: 'right',
                  render: (r) => r.tradesToRecover ?? '—',
                },
              ]}
              data={report.recoveryPeriods}
              rowKey={(r) => `${r.peakDate}-${r.troughDate}-${r.maxDrawdownAmount}`}
              emptyMessage="No drawdown periods recorded yet."
            />
          </Card>
        </div>
      )}

      {tab === 'adaptive' && (
        <div className="space-y-4">
          <Card
            title="Adaptive Risk–Reward Calibration"
            subtitle="Configure adaptive mode and sample reliability threshold. Hard Trading Plan caps always apply."
            actions={<SlidersHorizontal className="h-4 w-4 text-slate-400" />}
          >
            <form onSubmit={handleSaveSettings} className="grid gap-3 sm:grid-cols-6 items-end">
              <Select
                label="Risk Mode"
                value={riskMode}
                onChange={(e) => setRiskMode(e.target.value as AdaptiveRiskMode)}
              >
                <option value="CONSERVATIVE">CONSERVATIVE</option>
                <option value="BALANCED">BALANCED</option>
                <option value="AGGRESSIVE">AGGRESSIVE</option>
                <option value="CUSTOM">CUSTOM</option>
              </Select>
              <Input
                label="Min Reliable Sample"
                type="number"
                value={minSample}
                onChange={(e) => setMinSample(e.target.value)}
              />
              <Input
                label="Min Required RR"
                type="number"
                step="0.1"
                value={minRr}
                onChange={(e) => setMinRr(e.target.value)}
              />
              <Input
                label="Custom Multiplier"
                type="number"
                step="0.05"
                value={customMult}
                onChange={(e) => setCustomMult(e.target.value)}
                disabled={riskMode !== 'CUSTOM'}
              />
              <Input
                label="Drawdown Scale (%)"
                type="number"
                step="1"
                value={drawdownThresh}
                onChange={(e) => setDrawdownThresh(e.target.value)}
              />
              <Button type="submit" disabled={savingSettings}>
                {savingSettings ? 'Saving...' : 'Save Calibration'}
              </Button>
            </form>
          </Card>

          <Card
            title="Adaptive Recommendations vs Actual Outcomes"
            subtitle={`Followed: ${outcomes?.acceptedSuggestionCount ?? 0} (${formatINR(outcomes?.realizedPnlWhenFollowed)}) • Overridden: ${outcomes?.overriddenSuggestionCount ?? 0} (${formatINR(outcomes?.realizedPnlWhenOverridden)})`}
          >
            <DataTable
              columns={[
                {
                  key: 'time',
                  header: 'Time (IST)',
                  render: (r) => (
                    <span className="font-mono-nums text-[11px]">
                      {formatISTDateTime(r.createdAt)}
                    </span>
                  ),
                },
                {
                  key: 'sym',
                  header: 'Symbol',
                  render: (r) => String(r.inputs.symbol ?? '—'),
                },
                {
                  key: 'dec',
                  header: 'Decision',
                  render: (r) => (
                    <Badge
                      variant={
                        r.decision === 'ACCEPT'
                          ? 'success'
                          : r.decision === 'REJECT'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {r.decision}
                    </Badge>
                  ),
                },
                {
                  key: 'sug',
                  header: 'Suggested Qty / Risk',
                  align: 'right',
                  render: (r) =>
                    `${r.outputs.suggestedQuantity} / ${formatINR(r.outputs.suggestedRiskAmount)}`,
                },
                {
                  key: 'pnl',
                  header: 'Linked P&L',
                  align: 'right',
                  render: (r) => formatINR(r.linkedPositionPnl),
                },
              ]}
              data={outcomes?.recentSnapshots ?? []}
              rowKey={(r) => r.id}
              emptyMessage="No adaptive recommendation snapshots recorded yet."
            />
          </Card>
        </div>
      )}

      {/* Trade-by-Trade Drill-Down Modal */}
      <Modal
        open={Boolean(drillDetail)}
        onClose={() => setDrillDetail(null)}
        title={`Trade Drill-Down — ${drillDetail?.trade.symbol ?? ''}`}
      >
        {drillDetail && (
          <div className="max-h-[75vh] space-y-3 overflow-y-auto text-xs">
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono-nums text-slate-700">
              <div>
                Entry / Exit: {formatINR(drillDetail.trade.averagePrice)} /{' '}
                {formatINR(drillDetail.trade.exitPrice)}
              </div>
              <div>
                Qty / Lots: {drillDetail.trade.quantity} (lot {drillDetail.trade.lotSize})
              </div>
              <div>
                Planned / Actual Risk: {formatINR(drillDetail.trade.plannedRisk)} /{' '}
                {formatINR(drillDetail.trade.actualRisk)}
              </div>
              <div>
                Planned / Actual RR: {drillDetail.trade.plannedRr ?? '—'} /{' '}
                {drillDetail.trade.actualRr ?? '—'}
              </div>
              <div>
                Gross / Net P&L: {formatINR(drillDetail.trade.grossPnl)} /{' '}
                {formatINR(drillDetail.trade.netPnl)}
              </div>
              <div>
                Costs / Hold: {formatINR(drillDetail.trade.tradingCosts)} /{' '}
                {drillDetail.trade.holdingDurationMinutes ?? '—'}m
              </div>
            </div>

            {drillDetail.journalEntries.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  Journal Notes & Reasoning
                </div>
                {drillDetail.journalEntries.map((j) => (
                  <div key={j.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                    <div className="font-semibold text-slate-900">
                      {j.title || j.entryDate} ({j.ruleAdherence})
                    </div>
                    <p className="mt-1 text-slate-700">{j.notes}</p>
                    {j.lessonsLearned && (
                      <p className="mt-1 font-medium text-blue-700">Lesson: {j.lessonsLearned}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {drillDetail.screenshots.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  Trade Screenshots ({drillDetail.screenshots.length})
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {drillDetail.screenshots.map((s) => (
                    <div key={s.id} className="rounded-lg border border-slate-200 bg-white p-1.5">
                      <Badge variant="neutral" className="mb-1">
                        {s.category}
                      </Badge>
                      <img
                        src={s.imageDataUrl}
                        alt={s.caption ?? s.category}
                        className="max-h-32 w-full rounded object-cover"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {drillDetail.aiFeedbackHistory.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  AI Coach Feedback History
                </div>
                {drillDetail.aiFeedbackHistory.map((f) => (
                  <div key={f.id} className="rounded-lg border border-blue-200 bg-blue-50 p-2.5">
                    <div className="text-[10px] font-semibold text-blue-700">
                      {f.providerId} / {f.modelId} ({f.decisionStatus})
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-slate-700">{f.feedbackText}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

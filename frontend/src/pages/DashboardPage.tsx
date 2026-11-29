import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Info,
  Plus,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { DashboardSummary, PaperOrder } from '@ptrm/shared';
import { apiClient, ApiClientError } from '../lib/api';
import { formatINR, formatISTDateTime } from '../lib/formatters';
import { Badge } from '../components/ui/Badge';

type CurveSlice = 'ALL' | '20' | '10';
type OrderFilter = 'ALL' | 'FILLED' | 'REJECTED' | 'PENDING';

interface EquityStats {
  maxRunUp: number;
  maxDrawdown: number;
  maxDrawdownPct: number | null;
}

function computeEquityStats(
  points: DashboardSummary['equityCurve'],
  capital: number | null
): EquityStats {
  if (points.length === 0) {
    return { maxRunUp: 0, maxDrawdown: 0, maxDrawdownPct: null };
  }
  let peak = 0;
  let maxRunUp = 0;
  let maxDd = 0;
  for (const pt of points) {
    if (pt.cumulativePnl > peak) peak = pt.cumulativePnl;
    if (pt.cumulativePnl > maxRunUp) maxRunUp = pt.cumulativePnl;
    const dd = peak - pt.cumulativePnl;
    if (dd > maxDd) maxDd = dd;
  }
  const ddPct = capital && capital > 0 ? Number(((maxDd / capital) * 100).toFixed(2)) : null;
  return { maxRunUp, maxDrawdown: maxDd, maxDrawdownPct: ddPct };
}

function StitchEquityChart({
  points,
  peakToday,
  lockedFloor,
}: {
  points: DashboardSummary['equityCurve'];
  peakToday: number;
  lockedFloor: number | null;
}) {
  if (points.length === 0) {
    return (
      <div className="flex h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-6 text-center">
        <TrendingUp className="mb-2 h-6 w-6 text-slate-300" />
        <p className="text-xs font-medium text-slate-500">
          No closed paper trades yet. Close a paper position to plot your cumulative realized curve.
        </p>
      </div>
    );
  }

  const series = [{ label: 'Base', cumulativePnl: 0 }, ...points];
  const values = series.map((p) => p.cumulativePnl);
  const rawMin = Math.min(0, ...values);
  const rawMax = Math.max(0, ...values);
  const span = rawMax - rawMin || 1;
  const w = 650;
  const h = 180;
  const padX = 24;
  const padY = 20;

  const toX = (idx: number) =>
    padX + (idx / Math.max(1, series.length - 1)) * (w - padX * 2);
  const toY = (val: number) =>
    h - padY - ((val - rawMin) / span) * (h - padY * 2);

  const coords = series.map((p, idx) => ({
    x: toX(idx),
    y: toY(p.cumulativePnl),
    val: p.cumulativePnl,
    prevVal: idx > 0 ? series[idx - 1]!.cumulativePnl : 0,
    label: p.label,
  }));

  const linePath = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const zeroY = toY(0);
  const lastCoord = coords[coords.length - 1]!;
  const areaPath = `${linePath} L ${lastCoord.x.toFixed(1)} ${zeroY.toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${zeroY.toFixed(1)} Z`;
  const isPositive = lastCoord.val >= 0;
  const strokeColor = isPositive ? '#059669' : '#e11d48';

  const midVal = (rawMax + rawMin) / 2;

  return (
    <div className="relative flex h-[250px] w-full flex-col justify-between overflow-hidden rounded-lg border border-slate-100 bg-slate-50/50 p-3">
      {/* Y-Axis Gridlines */}
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between px-4 py-4 select-none">
        <div className="flex w-full items-center justify-between font-mono-nums text-[10px] text-slate-400">
          <span className="w-full border-b border-slate-200/70" />
          <span className="pl-2 whitespace-nowrap">{formatINR(rawMax)}</span>
        </div>
        <div className="flex w-full items-center justify-between font-mono-nums text-[10px] text-slate-400">
          <span className="w-full border-b border-slate-200/60" />
          <span className="pl-2 whitespace-nowrap">{formatINR(midVal)}</span>
        </div>
        <div className="flex w-full items-center justify-between font-mono-nums text-[10px] font-semibold text-slate-500">
          <span className="w-full border-b border-dashed border-slate-300" />
          <span className="pl-2 whitespace-nowrap">{formatINR(rawMin)}</span>
        </div>
      </div>

      {/* Watermark & Locked Floor Badges */}
      <div className="pointer-events-none relative z-10 flex flex-wrap justify-end gap-2">
        {peakToday > 0 && (
          <span className="rounded border border-slate-200 bg-white/95 px-2 py-0.5 font-mono-nums text-[10px] font-medium text-slate-600 shadow-2xs">
            Peak {formatINR(peakToday)}
          </span>
        )}
        {lockedFloor !== null && (
          <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono-nums text-[10px] font-semibold text-amber-800 shadow-2xs">
            Floor Locked {formatINR(lockedFloor)}
          </span>
        )}
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="relative z-10 h-full w-full overflow-visible" preserveAspectRatio="none">
        <defs>
          <linearGradient id="ptrmEquityFill" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={isPositive ? '#10b981' : '#f43f5e'} stopOpacity="0.22" />
            <stop offset="70%" stopColor={isPositive ? '#10b981' : '#f43f5e'} stopOpacity="0.05" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>

        <line
          x1={padX}
          y1={zeroY}
          x2={w - padX}
          y2={zeroY}
          stroke="#cbd5e1"
          strokeDasharray="4 4"
        />

        <path d={areaPath} fill="url(#ptrmEquityFill)" />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {coords.slice(1).map((c, idx) => {
          const isLast = idx === coords.length - 2;
          const isStepUp = c.val >= c.prevVal;
          const nodeColor = isStepUp ? '#059669' : '#e11d48';
          return (
            <circle
              key={`${c.label}-${idx}`}
              cx={c.x}
              cy={c.y}
              r={isLast ? 4.5 : 3.2}
              fill={isLast ? nodeColor : '#ffffff'}
              stroke={isLast ? '#ffffff' : nodeColor}
              strokeWidth="2.2"
            >
              <title>{`${c.label}: ${formatINR(c.val)}`}</title>
            </circle>
          );
        })}
      </svg>

      {/* X-Axis Summary Labels */}
      <div className="relative z-10 flex items-center justify-between border-t border-slate-200/70 px-2 pt-1.5 font-mono-nums text-[10px] text-slate-400">
        <span>Start (₹0)</span>
        <span>{points.length} closed trade{points.length === 1 ? '' : 's'}</span>
        <span className={`font-bold ${isPositive ? 'text-emerald-700' : 'text-rose-700'}`}>
          Latest ({formatINR(lastCoord.val)})
        </span>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [curveSlice, setCurveSlice] = useState<CurveSlice>('ALL');
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('ALL');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<DashboardSummary>('/paper/dashboard');
      setSummary(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load terminal telemetry');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const realized = summary?.dailyRisk.realizedPnl ?? 0;
  const unrealized = summary?.unrealizedPnl ?? 0;
  const peakToday = summary?.dailyRisk.peakRealizedPnl ?? 0;
  const capital =
    summary?.budgetSummary?.effectiveCapital ?? summary?.activeProfile?.capitalAllocated ?? null;
  const realizedPct =
    capital && capital > 0 ? Number(((realized / capital) * 100).toFixed(2)) : null;

  const dailyLossCap =
    summary?.budgetSummary?.dailyLossBudget ?? summary?.activeProfile?.maxDailyLossAbs ?? null;
  const dailyLossUsedPct =
    dailyLossCap && dailyLossCap > 0 && realized < 0
      ? Math.min(100, Number(((Math.abs(realized) / dailyLossCap) * 100).toFixed(1)))
      : 0;

  const currentOpenRisk = summary?.budgetSummary?.currentOpenRisk ?? 0;
  const maxOpenRisk = summary?.budgetSummary?.maxTotalOpenRiskAmount ?? null;
  const openRiskPct =
    maxOpenRisk && maxOpenRisk > 0
      ? Math.min(100, Number(((currentOpenRisk / maxOpenRisk) * 100).toFixed(1)))
      : 0;

  const tradesCount = summary?.dailyRisk.tradesCount ?? 0;
  const maxTrades = summary?.activeProfile?.maxTradesPerDay ?? null;
  const remainingSlots = maxTrades !== null ? Math.max(0, maxTrades - tradesCount) : null;

  const visibleCurve = useMemo(() => {
    const raw = summary?.equityCurve ?? [];
    if (curveSlice === '10') return raw.slice(-10);
    if (curveSlice === '20') return raw.slice(-20);
    return raw;
  }, [summary?.equityCurve, curveSlice]);

  const equityStats = useMemo(
    () => computeEquityStats(summary?.equityCurve ?? [], capital),
    [summary?.equityCurve, capital]
  );

  const recentOrders = summary?.recentOrders ?? [];
  const filledCount = recentOrders.filter((o) => o.status === 'FILLED').length;
  const rejectedCount = recentOrders.filter((o) => o.status === 'REJECTED').length;
  const pendingCount = recentOrders.filter((o) => o.status === 'PENDING').length;

  const filteredOrders = useMemo(() => {
    if (orderFilter === 'ALL') return recentOrders;
    return recentOrders.filter((o) => o.status === orderFilter);
  }, [recentOrders, orderFilter]);

  const orderDotList: PaperOrder[] = recentOrders.slice(0, 8);
  const placeholderDotCount = Math.max(
    0,
    Math.min(8, maxTrades ?? 8) - orderDotList.length
  );

  return (
    <div className="space-y-5">
      {/* Top Command & Action Bar */}
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200/80 bg-white px-6 py-4 shadow-xs md:flex-row md:items-center">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Terminal Dashboard
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 font-mono-nums text-[10px] font-bold text-emerald-800">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              <span>PAPER ENGINE ACTIVE</span>
            </span>
            {(summary?.dailyRisk.dailyLossLocked || summary?.dailyRisk.profitLockTriggered) && (
              <Badge variant="danger">Session Locked</Badge>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Paper-trading telemetry, daily risk budget utilization, and cumulative realized curve.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto">
          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <Link
            to="/trade-entry"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs shadow-blue-500/20 transition-colors hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Paper Order</span>
          </Link>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
          {error}
        </div>
      )}

      {/* Key Metrics Telemetry Grid (4 Cards) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Today Realized P&L */}
        <div className="flex flex-col justify-between space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs transition-colors hover:border-slate-300">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Today Realized P&amp;L
            </span>
            {realizedPct !== null ? (
              <span
                className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono-nums text-[11px] font-bold ${
                  realizedPct >= 0
                    ? 'border-emerald-200/70 bg-emerald-50 text-emerald-700'
                    : 'border-rose-200/70 bg-rose-50 text-rose-700'
                }`}
              >
                {realizedPct >= 0 ? `+${realizedPct}%` : `${realizedPct}%`}
              </span>
            ) : (
              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono-nums text-[10px] font-semibold text-slate-500">
                SESSION
              </span>
            )}
          </div>
          <div>
            <div
              className={`font-mono-nums text-2xl font-bold tracking-tight ${
                !summary
                  ? 'text-slate-900'
                  : realized >= 0
                    ? 'text-emerald-600'
                    : 'text-rose-600'
              }`}
            >
              {summary ? formatINR(realized) : '—'}
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>
                Peak Today:{' '}
                <strong className="font-mono-nums font-semibold text-slate-800">
                  {summary ? formatINR(peakToday) : '—'}
                </strong>
              </span>
              <span className="font-mono-nums text-slate-400">
                {dailyLossCap ? `Limit: -${formatINR(dailyLossCap)}` : 'No Daily Limit'}
              </span>
            </div>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                realized < 0 ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
              style={{
                width:
                  realized < 0
                    ? `${dailyLossUsedPct}%`
                    : realized > 0
                      ? '100%'
                      : '0%',
              }}
            />
          </div>
        </div>

        {/* Card 2: Open Unrealized MTM */}
        <div className="flex flex-col justify-between space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs transition-colors hover:border-slate-300">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Open Unrealized MTM
            </span>
            {(summary?.openPositionsCount ?? 0) > 0 ? (
              <span className="inline-flex items-center gap-1 rounded border border-emerald-200/70 bg-emerald-50 px-1.5 py-0.5 font-mono-nums text-[10px] font-bold text-emerald-700">
                <span className="h-1.5 w-1.5 animate-ping rounded-full bg-emerald-500" />
                <span>LIVE</span>
              </span>
            ) : (
              <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono-nums text-[10px] font-semibold text-slate-500">
                FLAT
              </span>
            )}
          </div>
          <div>
            <div
              className={`font-mono-nums text-2xl font-bold tracking-tight ${
                !summary || unrealized === 0
                  ? 'text-slate-900'
                  : unrealized > 0
                    ? 'text-emerald-600'
                    : 'text-rose-600'
              }`}
            >
              {summary ? formatINR(unrealized) : '—'}
            </div>
            <div className="mt-2 text-[11px] font-medium text-slate-500">
              {summary?.openPositionsCount ?? 0} Active Position
              {(summary?.openPositionsCount ?? 0) === 1 ? '' : 's'}
              {summary?.activeProfile?.maxOpenPositions !== null &&
              summary?.activeProfile?.maxOpenPositions !== undefined && (
                <span className="text-slate-400">
                  {' '}
                  (Cap: {summary.activeProfile.maxOpenPositions})
                </span>
              )}
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between font-mono-nums text-[10px] text-slate-400">
              <span>
                Open Risk:{' '}
                <span className="font-semibold text-slate-700">{formatINR(currentOpenRisk)}</span>
                {maxOpenRisk !== null ? ` / ${formatINR(maxOpenRisk)}` : ''}
              </span>
              <span className="font-bold text-slate-600">
                {maxOpenRisk !== null ? `${openRiskPct}%` : '—'}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-blue-600 transition-all duration-500"
                style={{ width: `${openRiskPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Card 3: Daily Trades */}
        <div className="flex flex-col justify-between space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs transition-colors hover:border-slate-300">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Daily Trades
            </span>
            <span className="rounded border border-slate-200/70 bg-slate-100 px-1.5 py-0.5 font-mono-nums text-[10px] font-bold text-slate-600">
              {maxTrades !== null ? `Cap: ${maxTrades}` : 'Uncapped'}
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono-nums text-2xl font-bold tracking-tight text-slate-900">
                {tradesCount}
              </span>
              <span className="text-xs font-medium text-slate-400">
                {maxTrades !== null ? `/ ${maxTrades} executed` : 'executed today'}
              </span>
            </div>
            <div className="mt-2 text-[11px] font-medium text-slate-500">
              Win Rate:{' '}
              {summary?.winRatePct !== null && summary?.winRatePct !== undefined ? (
                <>
                  <strong className="font-mono-nums font-semibold text-emerald-600">
                    {summary.winRatePct}%
                  </strong>{' '}
                  ({summary.totalClosedTrades} closed)
                </>
              ) : (
                <span className="text-slate-400">No closed trades yet</span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 pt-0.5">
            {orderDotList.map((ord) => (
              <div
                key={ord.id}
                title={`${ord.symbol} (${ord.status})`}
                className={`h-2.5 w-2.5 rounded-full ${
                  ord.status === 'FILLED'
                    ? 'bg-emerald-500'
                    : ord.status === 'REJECTED'
                      ? 'bg-rose-500'
                      : 'bg-amber-400'
                }`}
              />
            ))}
            {Array.from({ length: placeholderDotCount }).map((_, idx) => (
              <div key={`slot-${idx}`} className="h-2.5 w-2.5 rounded-full bg-slate-200" />
            ))}
            {remainingSlots !== null && (
              <span className="pl-1 font-mono-nums text-[10px] text-slate-400">
                {remainingSlots} slots rem.
              </span>
            )}
          </div>
        </div>

        {/* Card 4: Active Trading Plan */}
        <div className="flex flex-col justify-between space-y-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs transition-colors hover:border-slate-300">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Active Trading Plan
            </span>
            {summary?.activePlan || summary?.activeProfile ? (
              <span className="rounded border border-blue-200/70 bg-blue-50 px-1.5 py-0.5 font-mono-nums text-[10px] font-bold text-blue-700">
                ENFORCED
              </span>
            ) : (
              <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono-nums text-[10px] font-bold text-slate-500">
                UNSET
              </span>
            )}
          </div>
          <div>
            <div className="truncate text-sm font-bold text-slate-900">
              {summary?.activePlan?.title ?? summary?.activeProfile?.profileName ?? 'None Active'}
            </div>
            <p className="mt-1 truncate text-[11px] text-slate-500">
              {summary?.budgetSummary
                ? `Primary Avail: ${formatINR(summary.budgetSummary.primaryAvailableRisk)} | Open Risk: ${formatINR(summary.budgetSummary.currentOpenRisk)}`
                : capital !== null
                  ? `Capital Allocated: ${formatINR(capital)}`
                  : 'Configure a Trading Plan to enforce limits'}
            </p>
          </div>
          <Link
            to="/trading-plans"
            className="group inline-flex items-center gap-1 pt-1 text-xs font-semibold text-blue-600 transition-colors hover:text-blue-800"
          >
            <span>Trading Plan Builder</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </section>

      {/* Middle Section: Cumulative Realized Curve & Session Guardrails */}
      <section className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left Main Panel: Equity Chart (8 cols) */}
        <div className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-8">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-2 sm:flex-row sm:items-center">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-blue-600" />
                <h2 className="text-sm font-bold tracking-tight text-slate-900">
                  Cumulative Paper Realized P&amp;L
                </h2>
              </div>
              <p className="text-[11px] text-slate-400">
                Closed positions sequence &amp; realized equity trajectory
              </p>
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 font-mono-nums text-[11px]">
              {(
                [
                  ['ALL', 'ALL'],
                  ['20', '20T'],
                  ['10', '10T'],
                ] as Array<[CurveSlice, string]>
              ).map(([slice, label]) => (
                <button
                  key={slice}
                  type="button"
                  onClick={() => setCurveSlice(slice)}
                  className={`rounded-md px-2.5 py-0.5 transition-colors ${
                    curveSlice === slice
                      ? 'border border-slate-200/70 bg-white font-bold text-slate-900 shadow-2xs'
                      : 'font-medium text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <StitchEquityChart
            points={visibleCurve}
            peakToday={peakToday}
            lockedFloor={summary?.dailyRisk.stepwiseLockedFloor ?? null}
          />

          <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200/70 bg-slate-50/80 p-3 text-xs sm:grid-cols-4">
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Max Run-up
              </span>
              <span className="font-mono-nums text-sm font-bold text-slate-900">
                {formatINR(Math.max(peakToday, equityStats.maxRunUp))}
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Max Drawdown
              </span>
              <span className="font-mono-nums text-sm font-bold text-rose-600">
                -{formatINR(equityStats.maxDrawdown)}
                {equityStats.maxDrawdownPct !== null ? ` (-${equityStats.maxDrawdownPct}%)` : ''}
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Closed / Win %
              </span>
              <span className="font-mono-nums text-sm font-bold text-slate-900">
                {summary?.totalClosedTrades ?? 0} ({summary?.winRatePct ?? '—'}%)
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Primary Budget
              </span>
              <span className="font-mono-nums text-sm font-bold text-slate-900">
                {summary?.budgetSummary
                  ? formatINR(summary.budgetSummary.primaryAvailableRisk)
                  : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Right Risk Panel: Session Guardrails (4 cols) */}
        <div className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold tracking-tight text-slate-900">
                Session Guardrails
              </h2>
            </div>
            <span
              title={
                summary?.activePlan
                  ? `Enforced by ${summary.activePlan.title}`
                  : 'Real-time risk guardrails'
              }
            >
              <Info className="h-4 w-4 text-slate-400" />
            </span>
          </div>

          <div className="space-y-2.5">
            {/* Guardrail 1: Daily Loss Lock */}
            <div className="space-y-1.5 rounded-lg border border-slate-200/70 bg-slate-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Daily Loss Lock</span>
                <Badge variant={summary?.dailyRisk.dailyLossLocked ? 'danger' : 'success'}>
                  {summary?.dailyRisk.dailyLossLocked ? 'LOCKED' : 'CLEAR'}
                </Badge>
              </div>
              <div className="flex items-center justify-between font-mono-nums text-[11px] text-slate-500">
                <span>Threshold Floor:</span>
                <span className="font-semibold text-rose-600">
                  {dailyLossCap ? `-${formatINR(dailyLossCap)}` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Risk Budget Used:</span>
                <span
                  className={`font-mono-nums font-semibold ${
                    realized >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {realized >= 0 ? '0.0% (In Profit)' : `${dailyLossUsedPct}%`}
                </span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200/70">
                <div
                  className={`h-full rounded-full ${
                    summary?.dailyRisk.dailyLossLocked ? 'bg-rose-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: realized < 0 ? `${dailyLossUsedPct}%` : '100%' }}
                />
              </div>
            </div>

            {/* Guardrail 2: Profit Protection */}
            <div className="space-y-1.5 rounded-lg border border-slate-200/70 bg-slate-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Profit Protection</span>
                <Badge
                  variant={
                    summary?.dailyRisk.profitLockTriggered
                      ? 'warning'
                      : summary?.activeProfile?.profitLockEnabled
                        ? 'info'
                        : 'neutral'
                  }
                >
                  {summary?.dailyRisk.profitLockTriggered
                    ? 'TRIGGERED'
                    : summary?.activeProfile?.profitLockEnabled
                      ? 'ARMED'
                      : 'OFF'}
                </Badge>
              </div>
              <div className="flex items-center justify-between font-mono-nums text-[11px] text-slate-500">
                <span>Locked Floor:</span>
                <span className="font-semibold text-emerald-600">
                  {summary?.dailyRisk.stepwiseLockedFloor !== null &&
                  summary?.dailyRisk.stepwiseLockedFloor !== undefined
                    ? formatINR(summary.dailyRisk.stepwiseLockedFloor)
                    : 'Not Armed Yet'}
                </span>
              </div>
              {summary?.activeProfile?.profitLockTriggerPct !== null &&
                summary?.activeProfile?.profitLockTriggerPct !== undefined && (
                  <div className="text-[10px] text-slate-400">
                    Triggers at +{summary.activeProfile.profitLockTriggerPct}% • Trail:{' '}
                    {summary.activeProfile.trailingDrawdownPct ?? '—'}%
                  </div>
                )}
            </div>

            {/* Guardrail 3: Max Open Risk Cap */}
            <div className="space-y-1.5 rounded-lg border border-slate-200/70 bg-slate-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Max Open Risk Cap</span>
                <Badge variant={maxOpenRisk !== null ? 'success' : 'neutral'}>
                  {maxOpenRisk !== null ? 'ENFORCING' : 'UNSET'}
                </Badge>
              </div>
              <div className="flex items-center justify-between font-mono-nums text-[11px] text-slate-500">
                <span>Aggregate Cap:</span>
                <span className="font-semibold text-slate-700">
                  {maxOpenRisk !== null ? formatINR(maxOpenRisk) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Current Open Risk:</span>
                <span className="font-mono-nums font-semibold text-slate-700">
                  {formatINR(currentOpenRisk)}
                </span>
              </div>
            </div>

            {/* Guardrail 4: Impulse / Cooldown Guard */}
            <div className="space-y-1.5 rounded-lg border border-slate-200/70 bg-slate-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Impulse / Cooldown Guard</span>
                <Badge variant={summary?.dailyRisk.cooldownUntil ? 'warning' : 'neutral'}>
                  {summary?.dailyRisk.cooldownUntil ? 'ACTIVE' : 'CLEAR'}
                </Badge>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Consecutive Losses:</span>
                <span className="font-mono-nums text-slate-700">
                  {summary?.dailyRisk.consecutiveLosses ?? 0}
                </span>
              </div>
              {summary?.dailyRisk.cooldownUntil && (
                <div className="font-mono-nums text-[10px] font-medium text-amber-700">
                  Cooldown until {formatISTDateTime(summary.dailyRisk.cooldownUntil)}
                </div>
              )}
            </div>

            {summary?.dailyRisk.lockedReason && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] font-medium text-rose-700">
                {summary.dailyRisk.lockedReason}
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 pt-2">
            <Link
              to="/profit-protection"
              className="group flex items-center justify-between text-xs font-semibold text-blue-600 transition-colors hover:text-blue-800"
            >
              <span>Inspect Profit Protection &amp; Risk</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Bottom Section: Recent Paper Orders Table */}
      <section className="space-y-3.5 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-2 sm:flex-row sm:items-center">
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold tracking-tight text-slate-900">Recent Paper Orders</h2>
            <p className="text-[11px] text-slate-400">
              Institutional simulator audit trail of order routing, execution, and risk evaluation
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['ALL', `All Orders (${recentOrders.length})`],
                ['FILLED', `Filled (${filledCount})`],
                ['REJECTED', `Rejected (${rejectedCount})`],
                ['PENDING', `Pending (${pendingCount})`],
              ] as Array<[OrderFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setOrderFilter(key)}
                className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
                  orderFilter === key
                    ? 'border border-blue-200/70 bg-blue-50 font-semibold text-blue-700'
                    : 'font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full text-left font-sans text-xs">
            <thead>
              <tr className="border-y border-slate-200/80 bg-slate-50/80 font-mono-nums text-[10px] uppercase tracking-wider text-slate-400">
                <th className="px-4 py-2.5 font-semibold">Time (IST)</th>
                <th className="px-4 py-2.5 font-semibold">Instrument</th>
                <th className="px-4 py-2.5 font-semibold">Type</th>
                <th className="px-4 py-2.5 text-right font-semibold">Qty</th>
                <th className="px-4 py-2.5 text-right font-semibold">Fill / Limit Price</th>
                <th className="px-4 py-2.5 text-right font-semibold">Est. Risk</th>
                <th className="px-4 py-2.5 font-semibold">Classification</th>
                <th className="px-4 py-2.5 text-center font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-500">
                    {recentOrders.length === 0
                      ? 'No paper orders placed yet.'
                      : 'No paper orders match the selected filter.'}
                  </td>
                </tr>
              ) : (
                filteredOrders.map((r) => (
                  <tr key={r.id} className="transition-colors hover:bg-slate-50/80">
                    <td className="px-4 py-2.5 font-mono-nums text-[11px] text-slate-500">
                      {formatISTDateTime(r.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-slate-900">
                      <div>{r.symbol}</div>
                      <div className="text-[10px] font-normal text-slate-400">
                        {r.exchange} • {r.strategyType}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono-nums text-[10px] font-bold ${
                          r.side === 'BUY'
                            ? 'border-emerald-200/70 bg-emerald-50 text-emerald-700'
                            : 'border-rose-200/70 bg-rose-50 text-rose-700'
                        }`}
                      >
                        {r.side}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-nums text-slate-700">
                      {r.quantity}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-nums text-slate-900">
                      {formatINR(r.filledPrice ?? r.limitPrice)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-nums text-slate-700">
                      {formatINR(r.estimatedRiskAmount)}
                    </td>
                    <td className="px-4 py-2.5 text-[11px] text-slate-500">
                      {r.tradeClassification.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <Badge
                        variant={
                          r.status === 'FILLED'
                            ? 'success'
                            : r.status === 'REJECTED'
                              ? 'danger'
                              : 'neutral'
                        }
                      >
                        {r.status}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between pt-1 text-[11px] font-medium text-slate-500">
          <span>
            Showing {filteredOrders.length} of {recentOrders.length} recent simulated orders
          </span>
          <Link to="/trade-entry" className="text-blue-600 hover:text-blue-800 hover:underline">
            View Full Order Book →
          </Link>
        </div>
      </section>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, AlertTriangle, Calculator, Sparkles, ArrowRightLeft } from 'lucide-react';
import type {
  AdaptiveRecommendation,
  AdaptiveRiskMode,
  ExchangeSegment,
  OptionType,
  OrderSide,
  OrderType,
  PaperOrder,
  RiskEvaluationResult,
  SpreadCalculationResult,
  SpreadLegInput,
  StrategyType,
  TradeClassification,
  TradeDecision,
  TradingPlan,
} from '@ptrm/shared';
import { apiClient, ApiClientError } from '../lib/api';
import { formatINR, formatISTDateTime } from '../lib/formatters';
import { useNotifications } from '../context/NotificationContext';
import { Card } from '../components/ui/Card';
import { Badge, type BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';

const SPREAD_STRATEGIES: StrategyType[] = [
  'BULL_CALL_SPREAD',
  'BEAR_CALL_SPREAD',
  'BULL_PUT_SPREAD',
  'BEAR_PUT_SPREAD',
];

const DECISION_BADGE: Record<TradeDecision, BadgeVariant> = {
  ACCEPT: 'success',
  REDUCE_POSITION_SIZE: 'warning',
  WAIT_MODIFY_SETUP: 'warning',
  REJECT: 'danger',
};

export function TradeEntryPage() {
  const { notify } = useNotifications();
  const [orders, setOrders] = useState<PaperOrder[]>([]);
  const [plans, setPlans] = useState<TradingPlan[]>([]);
  const [evaluation, setEvaluation] = useState<RiskEvaluationResult | null>(null);
  const [recommendation, setRecommendation] = useState<AdaptiveRecommendation | null>(null);
  const [spreadCalc, setSpreadCalc] = useState<SpreadCalculationResult | null>(null);
  const [evaluatingAdaptive, setEvaluatingAdaptive] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [tradeClassification, setTradeClassification] =
    useState<TradeClassification>('PRIMARY_SETUP');
  const [strategyType, setStrategyType] = useState<StrategyType>('OPTIONS_BUYING');
  const [riskModeOverride, setRiskModeOverride] = useState<AdaptiveRiskMode | ''>('');
  const [setupTag, setSetupTag] = useState('');
  const [exchange, setExchange] = useState<ExchangeSegment>('NSE_FO');
  const [symbol, setSymbol] = useState('NIFTY26DEC24500CE');
  const [instrumentType, setInstrumentType] = useState<OptionType>('CE');
  const [strikePrice, setStrikePrice] = useState('24500');
  const [expiryDate, setExpiryDate] = useState('2026-12-31');
  const [side, setSide] = useState<OrderSide>('BUY');
  const [orderType, setOrderType] = useState<OrderType>('MARKET');
  const [quantity, setQuantity] = useState('75');
  const [lotSize, setLotSize] = useState('75');
  const [executionPrice, setExecutionPrice] = useState('120');
  const [stopLossPrice, setStopLossPrice] = useState('100');
  const [targetPrice, setTargetPrice] = useState('160');
  const [tradingPlanId, setTradingPlanId] = useState('');

  // Defined-risk 2-leg spread state
  const [longStrike, setLongStrike] = useState('24500');
  const [longPrice, setLongPrice] = useState('140');
  const [shortStrike, setShortStrike] = useState('24700');
  const [shortPrice, setShortPrice] = useState('70');

  const isSpread = SPREAD_STRATEGIES.includes(strategyType);
  const isCreditSpread =
    strategyType === 'BEAR_CALL_SPREAD' || strategyType === 'BULL_PUT_SPREAD';

  const loadData = useCallback(async () => {
    try {
      const [ord, pln] = await Promise.all([
        apiClient.get<PaperOrder[]>('/paper/orders'),
        apiClient.get<TradingPlan[]>('/trading-plans'),
      ]);
      setOrders(ord);
      setPlans(pln);
      const active = pln.find((p) => p.isActive);
      if (active) setTradingPlanId(active.id);
    } catch {
      // Handled gracefully when DB is offline
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const buildSpreadLegs = (): SpreadLegInput[] => {
    const optType =
      strategyType === 'BULL_CALL_SPREAD' || strategyType === 'BEAR_CALL_SPREAD' ? 'CE' : 'PE';
    const qty = Number(quantity);
    const lSize = Number(lotSize) || 1;
    const exp = expiryDate || '2026-12-31';

    return [
      {
        symbol: `${symbol.trim().toUpperCase()}_${longStrike}${optType}`,
        optionType: optType,
        side: 'BUY',
        strikePrice: Number(longStrike),
        expiryDate: exp,
        price: Number(longPrice),
        quantity: qty,
        lotSize: lSize,
      },
      {
        symbol: `${symbol.trim().toUpperCase()}_${shortStrike}${optType}`,
        optionType: optType,
        side: 'SELL',
        strikePrice: Number(shortStrike),
        expiryDate: exp,
        price: Number(shortPrice),
        quantity: qty,
        lotSize: lSize,
      },
    ];
  };

  const buildOrderPayload = () => {
    const legs = isSpread ? buildSpreadLegs() : undefined;
    const netSpreadPrice = isSpread
      ? Math.max(1, Math.abs(Number(longPrice) - Number(shortPrice)))
      : Number(executionPrice);

    return {
      tradingMode: 'PAPER' as const,
      tradingPlanId: tradingPlanId || null,
      adaptiveRecommendationId: recommendation?.recommendationId ?? null,
      tradeClassification,
      strategyType,
      exchange,
      symbol: symbol.trim().toUpperCase(),
      instrumentType: isSpread
        ? strategyType.includes('CALL')
          ? ('CE' as const)
          : ('PE' as const)
        : instrumentType,
      strikePrice: strikePrice.trim() ? Number(strikePrice) : null,
      expiryDate: expiryDate.trim() || null,
      side: isSpread ? (isCreditSpread ? ('SELL' as const) : ('BUY' as const)) : side,
      orderType,
      quantity: Number(quantity),
      lotSize: Number(lotSize) || 1,
      executionPrice: netSpreadPrice,
      stopLossPrice: !isSpread && stopLossPrice.trim() ? Number(stopLossPrice) : null,
      targetPrice: targetPrice.trim() ? Number(targetPrice) : null,
      spreadLegs: legs,
    };
  };

  const handleValidateSpread = async () => {
    if (!isSpread) return;
    try {
      const res = await apiClient.post<SpreadCalculationResult>('/risk/validate-spread', {
        strategyType,
        legs: buildSpreadLegs(),
      });
      setSpreadCalc(res);
    } catch (err) {
      notify({
        title: 'Spread validation error',
        description: err instanceof ApiClientError ? err.message : 'Unable to validate spread',
        variant: 'error',
      });
    }
  };

  const handleEvaluateAdaptive = async () => {
    setEvaluatingAdaptive(true);
    try {
      const base = buildOrderPayload();
      const rec = await apiClient.post<AdaptiveRecommendation>('/adaptive/evaluate', {
        tradingMode: 'PAPER',
        tradingPlanId: base.tradingPlanId,
        tradeClassification: base.tradeClassification,
        strategyType: base.strategyType,
        exchange: base.exchange,
        symbol: base.symbol,
        instrumentType: base.instrumentType,
        side: base.side,
        quantity: base.quantity,
        lotSize: base.lotSize,
        entryPrice: base.executionPrice,
        stopLossPrice: base.stopLossPrice,
        targetPrice: base.targetPrice,
        setupTag: setupTag.trim() || null,
        spreadLegs: base.spreadLegs,
        riskModeOverride: riskModeOverride || undefined,
      });
      setRecommendation(rec);
      setEvaluation(rec.hardGateEvaluation);
    } catch (err) {
      notify({
        title: 'Adaptive evaluation failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to evaluate adaptive RR',
        variant: 'error',
      });
    } finally {
      setEvaluatingAdaptive(false);
    }
  };

  const handleApplySuggestion = () => {
    if (!recommendation) return;
    if (recommendation.suggestedQuantity >= recommendation.lotSize) {
      setQuantity(String(recommendation.suggestedQuantity));
    }
    if (!isSpread && recommendation.suggestedTargetPrice !== null) {
      setTargetPrice(String(recommendation.suggestedTargetPrice));
    }
    notify({
      title: 'Applied PTRM suggested sizing/target',
      description: 'Review and re-evaluate or submit when ready.',
      variant: 'info',
    });
  };

  const handlePreCheck = async () => {
    try {
      const result = await apiClient.post<RiskEvaluationResult>(
        '/risk/evaluate',
        buildOrderPayload()
      );
      setEvaluation(result);
    } catch (err) {
      notify({
        title: 'Risk check failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to evaluate risk',
        variant: 'error',
      });
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.post<{ order: PaperOrder; evaluation: RiskEvaluationResult }>(
        '/paper/orders',
        buildOrderPayload()
      );
      setEvaluation(res.evaluation);
      notify({
        title: `Paper Order Filled: ${res.order.symbol}`,
        description: `${res.order.tradeClassification} • Risk ${formatINR(res.order.estimatedRiskAmount)}`,
        variant: 'success',
      });
      await loadData();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'RISK_LIMIT_BREACHED') {
        const details = err.details as { evaluation?: RiskEvaluationResult } | undefined;
        if (details?.evaluation) setEvaluation(details.evaluation);
        notify({
          title: 'Order Rejected by Risk Engine',
          description: err.message,
          variant: 'error',
        });
        await loadData();
      } else {
        notify({
          title: 'Order submission failed',
          description: err instanceof ApiClientError ? err.message : 'Unexpected error',
          variant: 'error',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const orderColumns: ColumnDef<PaperOrder>[] = [
    {
      key: 'time',
      header: 'Time (IST)',
      render: (r) => <span className="font-mono-nums text-[11px]">{formatISTDateTime(r.createdAt)}</span>,
    },
    {
      key: 'symbol',
      header: 'Symbol / Strategy',
      render: (r) => (
        <div>
          <div className="font-medium">{r.symbol}</div>
          <div className="text-[10px] text-slate-500">
            {r.tradeClassification} • {r.strategyType}
          </div>
        </div>
      ),
    },
    {
      key: 'side',
      header: 'Side / Qty',
      render: (r) => (
        <span className={r.side === 'BUY' ? 'font-semibold text-emerald-600' : 'font-semibold text-rose-600'}>
          {r.side} {r.quantity}
        </span>
      ),
    },
    {
      key: 'risk',
      header: 'Risk (₹)',
      align: 'right',
      render: (r) => formatINR(r.estimatedRiskAmount),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <div>
          <Badge variant={r.status === 'FILLED' ? 'success' : 'danger'}>{r.status}</Badge>
          {r.rejectionReason && (
            <div className="mt-0.5 text-[10px] text-rose-600">{r.rejectionReason}</div>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Paper Trade Entry</h1>
            <Badge variant="success">Paper Mode Only</Badge>
            <Badge variant="info">Adaptive Risk–Reward Engine</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Evaluate adaptive sizing, net RR after costs, and backend risk gates before submitting
            paper orders.
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Paper Order Ticket" className="lg:col-span-2">
          <form onSubmit={handleSubmitOrder} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-4">
              <Select
                label="Trade Classification"
                value={tradeClassification}
                onChange={(e) => setTradeClassification(e.target.value as TradeClassification)}
              >
                <option value="PRIMARY_SETUP">Primary Setup (Reserve)</option>
                <option value="COUNTER_DIRECTIONAL">Counter-Directional</option>
                <option value="EXPERIMENTAL">Experimental</option>
              </Select>

              <Select
                label="Strategy Type"
                value={strategyType}
                onChange={(e) => {
                  setStrategyType(e.target.value as StrategyType);
                  setSpreadCalc(null);
                }}
              >
                <option value="OPTIONS_BUYING">Options Buying</option>
                <option value="BULL_CALL_SPREAD">Bull Call Spread</option>
                <option value="BEAR_CALL_SPREAD">Bear Call Spread</option>
                <option value="BULL_PUT_SPREAD">Bull Put Spread</option>
                <option value="BEAR_PUT_SPREAD">Bear Put Spread</option>
              </Select>

              <Select
                label="Trading Plan"
                value={tradingPlanId}
                onChange={(e) => setTradingPlanId(e.target.value)}
              >
                <option value="">Active Plan / Default</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} {p.isActive ? '(ACTIVE)' : ''}
                  </option>
                ))}
              </Select>

              <Select
                label="Adaptive Mode"
                value={riskModeOverride}
                onChange={(e) => setRiskModeOverride(e.target.value as AdaptiveRiskMode | '')}
              >
                <option value="">Profile Default</option>
                <option value="CONSERVATIVE">CONSERVATIVE</option>
                <option value="BALANCED">BALANCED</option>
                <option value="AGGRESSIVE">AGGRESSIVE</option>
                <option value="CUSTOM">CUSTOM</option>
              </Select>
            </div>

            <div className="grid gap-3 sm:grid-cols-5">
              <Select
                label="Exchange"
                value={exchange}
                onChange={(e) => setExchange(e.target.value as ExchangeSegment)}
              >
                <option value="NSE_FO">NSE_FO</option>
                <option value="BSE_FO">BSE_FO</option>
                <option value="NSE_EQ">NSE_EQ</option>
                <option value="MCX_FO">MCX_FO</option>
              </Select>
              <Input
                label={isSpread ? 'Underlying / Symbol' : 'Contract Symbol'}
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                required
              />
              <Input
                label="Setup Tag"
                value={setupTag}
                onChange={(e) => setSetupTag(e.target.value)}
                placeholder="e.g. VWAP Pullback"
              />
              <Input
                label="Quantity"
                type="number"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
              />
              <Input
                label="Lot Size"
                type="number"
                value={lotSize}
                onChange={(e) => setLotSize(e.target.value)}
                required
              />
            </div>

            {!isSpread ? (
              <div className="grid gap-3 sm:grid-cols-5">
                <Select
                  label="Option Type"
                  value={instrumentType}
                  onChange={(e) => setInstrumentType(e.target.value as OptionType)}
                >
                  <option value="CE">CE</option>
                  <option value="PE">PE</option>
                  <option value="FUT">FUT</option>
                  <option value="EQ">EQ</option>
                </Select>
                <Select
                  label="Side"
                  value={side}
                  onChange={(e) => setSide(e.target.value as OrderSide)}
                >
                  <option value="BUY">BUY</option>
                  <option value="SELL">SELL (Naked Blocked)</option>
                </Select>
                <Select
                  label="Order Type"
                  value={orderType}
                  onChange={(e) => setOrderType(e.target.value as OrderType)}
                >
                  <option value="MARKET">MARKET</option>
                  <option value="LIMIT">LIMIT</option>
                  <option value="SL">SL</option>
                </Select>
                <Input
                  label="Entry Price (₹)"
                  type="number"
                  step="0.05"
                  value={executionPrice}
                  onChange={(e) => setExecutionPrice(e.target.value)}
                  required
                />
                <Input
                  label="Stop Loss (₹)"
                  type="number"
                  step="0.05"
                  value={stopLossPrice}
                  onChange={(e) => setStopLossPrice(e.target.value)}
                />
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    Defined-Risk 2-Leg Spread Parameters
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleValidateSpread()}
                  >
                    <Calculator className="h-3 w-3" />
                    Validate Spread
                  </Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-5">
                  <Input
                    label="Long Leg Strike"
                    type="number"
                    value={longStrike}
                    onChange={(e) => setLongStrike(e.target.value)}
                  />
                  <Input
                    label="Long Price (₹)"
                    type="number"
                    step="0.05"
                    value={longPrice}
                    onChange={(e) => setLongPrice(e.target.value)}
                  />
                  <Input
                    label="Short Leg Strike"
                    type="number"
                    value={shortStrike}
                    onChange={(e) => setShortStrike(e.target.value)}
                  />
                  <Input
                    label="Short Price (₹)"
                    type="number"
                    step="0.05"
                    value={shortPrice}
                    onChange={(e) => setShortPrice(e.target.value)}
                  />
                  <Input
                    label="Expiry Date"
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                  />
                </div>
                {spreadCalc && (
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
                    {spreadCalc.valid ? (
                      <div className="flex flex-wrap gap-4 font-mono-nums">
                        <span className="font-semibold text-rose-600">
                          Max Loss: {formatINR(spreadCalc.totalRiskWithCosts)}
                        </span>
                        <span className="font-semibold text-emerald-600">
                          Max Profit: {formatINR(spreadCalc.maxProfit)}
                        </span>
                        <span className="text-slate-700">
                          R:R: {spreadCalc.rewardToRiskRatio ?? '—'}
                        </span>
                        <span className="text-slate-500">
                          Est. Costs: {formatINR(spreadCalc.estimatedCosts)}
                        </span>
                      </div>
                    ) : (
                      <div className="font-medium text-rose-600">{spreadCalc.errors.join(' | ')}</div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Strike (Single Leg)"
                type="number"
                value={strikePrice}
                onChange={(e) => setStrikePrice(e.target.value)}
              />
              <Input
                label="Target Price (₹)"
                type="number"
                step="0.05"
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => void handleEvaluateAdaptive()}
                disabled={evaluatingAdaptive}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {evaluatingAdaptive ? 'Analyzing...' : 'Analyze Adaptive RR'}
              </Button>
              <Button type="button" variant="secondary" onClick={() => void handlePreCheck()}>
                <ShieldCheck className="h-3.5 w-3.5" />
                Hard Risk Pre-Check
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Evaluating & Filling...' : 'Submit Paper Order'}
              </Button>
            </div>
          </form>
        </Card>

        <Card title="Backend Risk Gate">
          {!evaluation ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Click <strong>Analyze Adaptive RR</strong> or <strong>Hard Risk Pre-Check</strong> to
              inspect backend risk rules.
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Hard Gate Verdict</span>
                <Badge variant={evaluation.allowed ? 'success' : 'danger'}>
                  {evaluation.allowed ? 'APPROVED' : 'REJECTED'}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Total Risk (incl. costs)</span>
                <span className="font-mono-nums font-semibold text-slate-900">
                  {formatINR(evaluation.estimatedRiskAmount)}
                </span>
              </div>
              {evaluation.violations.length > 0 && (
                <div className="space-y-1.5">
                  {evaluation.violations.map((v, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-700"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <div>
                        <div className="font-semibold">{v.rule}</div>
                        <div>{v.message}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      {recommendation && (
        <Card
          title="Adaptive Risk–Reward Recommendation"
          subtitle={`Algorithm ${recommendation.algorithmVersion} • Mode: ${recommendation.riskMode} • Profile: ${recommendation.riskProfileUsed}`}
          actions={
            <div className="flex items-center gap-2">
              <Badge variant={DECISION_BADGE[recommendation.decision]}>
                {recommendation.decision.replace(/_/g, ' ')}
              </Badge>
              {recommendation.suggestedLots >= 1 && (
                <Button size="sm" variant="secondary" onClick={handleApplySuggestion}>
                  <ArrowRightLeft className="h-3 w-3" />
                  Apply Suggested Size & Target
                </Button>
              )}
            </div>
          }
        >
          <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Risk Amount (User vs PTRM)
              </div>
              <div className="font-mono-nums text-slate-700">
                User: <span className="font-medium text-slate-900">{formatINR(recommendation.userEnteredRiskAmount)}</span>
              </div>
              <div className="font-mono-nums text-slate-700">
                PTRM Suggested: <span className="font-semibold text-emerald-600">{formatINR(recommendation.suggestedRiskAmount)}</span>
              </div>
            </div>

            <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Position Size (User vs PTRM)
              </div>
              <div className="font-mono-nums text-slate-700">
                User: {recommendation.userQuantity} ({recommendation.userLots} lot)
              </div>
              <div className="font-mono-nums text-slate-700">
                PTRM Suggested:{' '}
                <span className="font-semibold text-emerald-600">
                  {recommendation.suggestedQuantity} ({recommendation.suggestedLots} lot)
                </span>
              </div>
            </div>

            <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                RR & Breakeven Win Rate
              </div>
              <div className="font-mono-nums text-slate-700">
                Proposed Net RR:{' '}
                <span className="font-semibold text-slate-900">
                  {recommendation.proposedRrAfterCosts !== null
                    ? `${recommendation.proposedRrAfterCosts}:1`
                    : '—'}
                </span>{' '}
                (Min {recommendation.minimumRequiredRr}:1)
              </div>
              <div className="font-mono-nums text-[11px] text-slate-500">
                Breakeven Win %:{' '}
                {recommendation.breakevenWinRatePct !== null
                  ? `${recommendation.breakevenWinRatePct}%`
                  : '—'}
              </div>
            </div>

            <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Net Profit / Loss Projection
              </div>
              <div className="font-mono-nums font-semibold text-emerald-600">
                Net Profit: {formatINR(recommendation.potentialNetProfit)} (Gross{' '}
                {formatINR(recommendation.potentialGrossProfit)})
              </div>
              <div className="font-mono-nums font-semibold text-rose-600">
                Net Loss: {formatINR(recommendation.potentialNetLoss)} (Costs{' '}
                {formatINR(recommendation.estimatedCosts)})
              </div>
            </div>

            <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Historical Setup Baseline
              </div>
              <div className="font-mono-nums text-slate-800">
                Win Rate:{' '}
                {recommendation.historicalSetupWinRatePct !== null
                  ? `${recommendation.historicalSetupWinRatePct}%`
                  : '—'}{' '}
                (n={recommendation.historicalSetupSampleSize})
              </div>
              <div className="text-[11px] text-slate-500">
                Reliability: {recommendation.dataReliability.replace(/_/g, ' ')} • Expectancy:{' '}
                {formatINR(recommendation.historicalStrategyExpectancy)}
              </div>
            </div>

            <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Remaining Risk Budgets
              </div>
              <div className="font-mono-nums font-medium text-slate-900">
                Daily: {formatINR(recommendation.remainingDailyRiskBudget)}
              </div>
              <div className="font-mono-nums text-[11px] text-slate-500">
                Bucket: {formatINR(recommendation.remainingClassificationBudget)} | Open Cap:{' '}
                {formatINR(recommendation.remainingOpenRiskCapacity)}
              </div>
            </div>

            <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Targets ({recommendation.targetMethodologyLabel.replace(/_/g, ' ')})
                </span>
                {recommendation.spreadBreakevens.length > 0 && (
                  <span className="font-mono-nums text-[11px] font-medium text-blue-600">
                    Spread BE: {recommendation.spreadBreakevens.join(', ')}
                  </span>
                )}
              </div>
              {recommendation.suggestedTargets.length > 0 ? (
                <div className="flex flex-wrap gap-2 font-mono-nums text-[11px]">
                  {recommendation.suggestedTargets.map((t) => (
                    <Badge key={t.rrMultiple} variant="neutral">
                      {t.rrMultiple}R: ₹{t.price}
                    </Badge>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-slate-500">
                  Defined-risk spread max profit / breakeven derived from strike structure.
                </div>
              )}
            </div>
          </div>

          <div className="mt-3 grid gap-2 text-xs md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Decision Reasons
              </div>
              <ul className="space-y-1 text-slate-700">
                {recommendation.reasons.map((r, idx) => (
                  <li key={idx}>• {r}</li>
                ))}
              </ul>
            </div>
            {recommendation.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                  Adaptive Warnings
                </div>
                <ul className="space-y-1 text-amber-800">
                  {recommendation.warnings.map((w, idx) => (
                    <li key={idx}>• {w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Card>
      )}

      <Card title="Paper Order Book">
        <DataTable
          columns={orderColumns}
          data={orders}
          rowKey={(r) => r.id}
          emptyMessage="No paper orders recorded yet."
        />
      </Card>
    </div>
  );
}

import React, { useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  Info,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  CapitalMode,
  ConsecutiveLossAction,
  CounterBudgetMode,
  GuardEnforcementMode,
  MarketBias,
  PlanRiskBudgetSummary,
  PlanStatus,
  PlanType,
  PnlMethodology,
  PostLossReserveBehavior,
  SpreadStrategyType,
  TradingModeAllowed,
  TradingPlan,
  TradingPlanConfig,
  ValueMode,
} from '@ptrm/shared';
import { tradingPlanSchema } from '@ptrm/shared';
import { apiClient, ApiClientError } from '../../lib/api';
import { formatINR } from '../../lib/formatters';
import { useNotifications } from '../../context/NotificationContext';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';

type BuilderTab = 'general' | 'capital' | 'reserve' | 'counter' | 'modes' | 'protection';

const TABS: Array<{ id: BuilderTab; label: string }> = [
  { id: 'general', label: '1. General & Rules' },
  { id: 'capital', label: '2. Capital & Risk' },
  { id: 'reserve', label: '3. Primary Reserve' },
  { id: 'counter', label: '4. Impulse Guard' },
  { id: 'modes', label: '5. Modes & Spreads' },
  { id: 'protection', label: '6. Profit Protection & Save' },
];

const SPREAD_TYPES: SpreadStrategyType[] = [
  'BULL_CALL_SPREAD',
  'BEAR_CALL_SPREAD',
  'BULL_PUT_SPREAD',
  'BEAR_PUT_SPREAD',
];

export interface PlanDraft {
  planDate: string;
  title: string;
  planType: PlanType;
  marketBias: MarketBias;
  status: PlanStatus;
  isActive: boolean;
  instrumentsText: string;
  rulesText: string;
  notes: string;

  // A. Capital & Risk (string fields so user explicitly configures values or loads editable example)
  tradingCapital: string;
  capitalMode: CapitalMode;
  riskPerTradeMode: ValueMode;
  riskPerTradeValue: string;
  dailyMaxLossMode: ValueMode;
  dailyMaxLossValue: string;
  maxTotalOpenRiskMode: ValueMode;
  maxTotalOpenRiskValue: string;
  maxTradesPerDay: string;
  maxOpenPositions: string;
  maxConsecutiveLosses: string;
  weeklyMaxLossMode: ValueMode;
  weeklyMaxLossValue: string;
  monthlyMaxLossMode: ValueMode;
  monthlyMaxLossValue: string;
  brokeragePerOrder: string;
  taxesAndChargesPct: string;
  slippagePct: string;
  includeCostsInRisk: boolean;
  sessionStart: string;
  sessionEnd: string;
  enforceSessionWindow: boolean;
  resetTimeIST: string;

  // B. Primary Reserve
  reserveEnabled: boolean;
  reservedPctOfDailyBudget: string;
  exploratoryPctOfDailyBudget: string;
  unallocatedBufferPct: string;
  protectPrimaryReserve: boolean;
  postLossBehavior: PostLossReserveBehavior;
  resetOnSessionStart: boolean;

  // C. Counter-Directional Guard
  counterEnabled: boolean;
  allowCounterDirectional: boolean;
  allowExperimental: boolean;
  maxRiskPerCounterTradeMode: ValueMode;
  maxRiskPerCounterTradeValue: string;
  maxCounterTradesPerDay: string;
  counterRiskBudgetMode: CounterBudgetMode;
  counterRiskBudgetValue: string;
  cooldownMinutesAfterLoss: string;
  consecutiveLossThreshold: string;
  consecutiveLossAction: ConsecutiveLossAction;
  blockCounterIfPrimaryReserveUntouched: boolean;
  enforcementMode: GuardEnforcementMode;

  // D. Trading Modes & Spreads
  allowedMode: TradingModeAllowed;
  spreadTemplates: Array<{
    templateType: SpreadStrategyType;
    enabled: boolean;
    defaultLots: string;
    lotSize: string;
    minRewardToRiskRatio: string;
    maxRiskPerSpreadAmount: string;
  }>;

  // E. Profit Protection
  ppEnabled: boolean;
  pnlMethodology: PnlMethodology;
  activationThresholdMode: ValueMode;
  activationThresholdValue: string;
  peakProfitLockPct: string;
  fixedProfitFloor: string;
  trailingDrawdownMode: ValueMode;
  trailingDrawdownValue: string;
  stepwiseLocks: Array<{ triggerProfitAmount: string; lockedFloorAmount: string }>;

  // F. Strategy Rules
  preferredSetupsText: string;
  entryChecklistText: string;
  exitRulesText: string;
  maxSlippageTolerancePct: string;
  allowAveragingDown: boolean;
}

export function createBlankDraft(): PlanDraft {
  return {
    planDate: new Date().toISOString().slice(0, 10),
    title: '',
    planType: 'DAILY',
    marketBias: 'NEUTRAL',
    status: 'DRAFT',
    isActive: false,
    instrumentsText: '',
    rulesText: '',
    notes: '',

    tradingCapital: '',
    capitalMode: 'FIXED',
    riskPerTradeMode: 'PERCENTAGE',
    riskPerTradeValue: '',
    dailyMaxLossMode: 'PERCENTAGE',
    dailyMaxLossValue: '',
    maxTotalOpenRiskMode: 'PERCENTAGE',
    maxTotalOpenRiskValue: '',
    maxTradesPerDay: '',
    maxOpenPositions: '',
    maxConsecutiveLosses: '',
    weeklyMaxLossMode: 'PERCENTAGE',
    weeklyMaxLossValue: '',
    monthlyMaxLossMode: 'PERCENTAGE',
    monthlyMaxLossValue: '',
    brokeragePerOrder: '20',
    taxesAndChargesPct: '0.05',
    slippagePct: '0.1',
    includeCostsInRisk: true,
    sessionStart: '09:15',
    sessionEnd: '15:30',
    enforceSessionWindow: false,
    resetTimeIST: '09:00',

    reserveEnabled: true,
    reservedPctOfDailyBudget: '',
    exploratoryPctOfDailyBudget: '',
    unallocatedBufferPct: '',
    protectPrimaryReserve: true,
    postLossBehavior: 'KEEP_LOCKED_RESERVE',
    resetOnSessionStart: true,

    counterEnabled: true,
    allowCounterDirectional: true,
    allowExperimental: false,
    maxRiskPerCounterTradeMode: 'PERCENTAGE',
    maxRiskPerCounterTradeValue: '',
    maxCounterTradesPerDay: '',
    counterRiskBudgetMode: 'PERCENTAGE_OF_DAILY',
    counterRiskBudgetValue: '',
    cooldownMinutesAfterLoss: '',
    consecutiveLossThreshold: '',
    consecutiveLossAction: 'BLOCK_COUNTER_ONLY',
    blockCounterIfPrimaryReserveUntouched: false,
    enforcementMode: 'BLOCK',

    allowedMode: 'BOTH',
    spreadTemplates: SPREAD_TYPES.map((t) => ({
      templateType: t,
      enabled: true,
      defaultLots: '1',
      lotSize: '75',
      minRewardToRiskRatio: '',
      maxRiskPerSpreadAmount: '',
    })),

    ppEnabled: false,
    pnlMethodology: 'NET_AFTER_COSTS',
    activationThresholdMode: 'PERCENTAGE',
    activationThresholdValue: '',
    peakProfitLockPct: '',
    fixedProfitFloor: '',
    trailingDrawdownMode: 'PERCENTAGE',
    trailingDrawdownValue: '',
    stepwiseLocks: [],

    preferredSetupsText: '',
    entryChecklistText: '',
    exitRulesText: '',
    maxSlippageTolerancePct: '',
    allowAveragingDown: false,
  };
}

export function createEditableExampleDraft(): PlanDraft {
  return {
    ...createBlankDraft(),
    title: 'Editable Example — NIFTY Intraday Plan',
    instrumentsText: 'NIFTY, BANKNIFTY',
    rulesText: 'Execute only on 15m structure confirmation\nRespect stop-loss without widening',
    tradingCapital: '500000',
    riskPerTradeMode: 'PERCENTAGE',
    riskPerTradeValue: '1',
    dailyMaxLossMode: 'PERCENTAGE',
    dailyMaxLossValue: '3',
    maxTotalOpenRiskMode: 'PERCENTAGE',
    maxTotalOpenRiskValue: '2',
    maxTradesPerDay: '6',
    maxOpenPositions: '2',
    maxConsecutiveLosses: '3',
    weeklyMaxLossMode: 'FIXED_AMOUNT',
    weeklyMaxLossValue: '35000',
    monthlyMaxLossMode: 'FIXED_AMOUNT',
    monthlyMaxLossValue: '90000',
    reservedPctOfDailyBudget: '70',
    exploratoryPctOfDailyBudget: '20',
    unallocatedBufferPct: '10',
    maxRiskPerCounterTradeMode: 'PERCENTAGE',
    maxRiskPerCounterTradeValue: '0.5',
    maxCounterTradesPerDay: '2',
    counterRiskBudgetMode: 'PERCENTAGE_OF_DAILY',
    counterRiskBudgetValue: '20',
    cooldownMinutesAfterLoss: '15',
    consecutiveLossThreshold: '2',
    ppEnabled: true,
    activationThresholdMode: 'PERCENTAGE',
    activationThresholdValue: '2',
    peakProfitLockPct: '60',
    fixedProfitFloor: '2500',
    trailingDrawdownMode: 'PERCENTAGE',
    trailingDrawdownValue: '0.6',
    stepwiseLocks: [{ triggerProfitAmount: '15000', lockedFloorAmount: '9000' }],
    preferredSetupsText: 'VWAP Pullback, Opening Range Breakout',
    entryChecklistText: 'Trend aligned on 15m\nOption spread/SL defined before entry',
    exitRulesText: 'Trail below swing low\nExit all intraday legs by 15:15 IST',
  };
}

export function draftFromPlan(plan: TradingPlan): PlanDraft {
  const base = createBlankDraft();
  const cfg = plan.config;
  base.planDate = plan.planDate;
  base.title = plan.title;
  base.planType = plan.planType;
  base.marketBias = plan.marketBias;
  base.status = plan.status;
  base.isActive = plan.isActive;
  base.instrumentsText = plan.instruments.join(', ');
  base.rulesText = plan.rules.join('\n');
  base.notes = plan.notes;

  if (!cfg) return base;

  const cr = cfg.capitalRisk;
  base.tradingCapital = String(cr.tradingCapital);
  base.capitalMode = cr.capitalMode;
  base.riskPerTradeMode = cr.riskPerTradeMode;
  base.riskPerTradeValue = String(cr.riskPerTradeValue);
  base.dailyMaxLossMode = cr.dailyMaxLossMode;
  base.dailyMaxLossValue = String(cr.dailyMaxLossValue);
  base.maxTotalOpenRiskMode = cr.maxTotalOpenRiskMode;
  base.maxTotalOpenRiskValue = String(cr.maxTotalOpenRiskValue);
  base.maxTradesPerDay = String(cr.maxTradesPerDay);
  base.maxOpenPositions = cr.maxOpenPositions !== null ? String(cr.maxOpenPositions) : '';
  base.maxConsecutiveLosses = cr.maxConsecutiveLosses !== null ? String(cr.maxConsecutiveLosses) : '';
  if (cr.weeklyMaxLossValue !== undefined && cr.weeklyMaxLossValue !== null) {
    base.weeklyMaxLossMode = cr.weeklyMaxLossMode ?? 'FIXED_AMOUNT';
    base.weeklyMaxLossValue = String(cr.weeklyMaxLossValue);
  } else {
    base.weeklyMaxLossMode = 'FIXED_AMOUNT';
    base.weeklyMaxLossValue = cr.weeklyMaxLossAmount !== null ? String(cr.weeklyMaxLossAmount) : '';
  }
  if (cr.monthlyMaxLossValue !== undefined && cr.monthlyMaxLossValue !== null) {
    base.monthlyMaxLossMode = cr.monthlyMaxLossMode ?? 'FIXED_AMOUNT';
    base.monthlyMaxLossValue = String(cr.monthlyMaxLossValue);
  } else {
    base.monthlyMaxLossMode = 'FIXED_AMOUNT';
    base.monthlyMaxLossValue =
      cr.monthlyMaxLossAmount !== null ? String(cr.monthlyMaxLossAmount) : '';
  }
  base.brokeragePerOrder = String(cr.costs.brokeragePerOrder);
  base.taxesAndChargesPct = String(cr.costs.taxesAndChargesPct);
  base.slippagePct = String(cr.costs.slippagePct);
  base.includeCostsInRisk = cr.costs.includeCostsInRisk;
  base.sessionStart = cr.session.startTime;
  base.sessionEnd = cr.session.endTime;
  base.enforceSessionWindow = cr.session.enforceSessionWindow;
  base.resetTimeIST = cr.session.resetTimeIST;

  const pr = cfg.primaryReserve;
  base.reserveEnabled = pr.enabled;
  base.reservedPctOfDailyBudget = String(pr.reservedPctOfDailyBudget);
  base.exploratoryPctOfDailyBudget = String(pr.exploratoryPctOfDailyBudget);
  base.unallocatedBufferPct = String(pr.unallocatedBufferPct);
  base.protectPrimaryReserve = pr.protectPrimaryReserve;
  base.postLossBehavior = pr.postLossBehavior;
  base.resetOnSessionStart = pr.resetOnSessionStart;

  const cd = cfg.counterDirectionalGuard;
  base.counterEnabled = cd.enabled;
  base.allowCounterDirectional = cd.allowCounterDirectional;
  base.allowExperimental = cd.allowExperimental;
  base.maxRiskPerCounterTradeMode = cd.maxRiskPerCounterTradeMode;
  base.maxRiskPerCounterTradeValue =
    cd.maxRiskPerCounterTradeValue !== null ? String(cd.maxRiskPerCounterTradeValue) : '';
  base.maxCounterTradesPerDay =
    cd.maxCounterTradesPerDay !== null ? String(cd.maxCounterTradesPerDay) : '';
  base.counterRiskBudgetMode = cd.counterRiskBudgetMode;
  base.counterRiskBudgetValue =
    cd.counterRiskBudgetValue !== null ? String(cd.counterRiskBudgetValue) : '';
  base.cooldownMinutesAfterLoss =
    cd.cooldownMinutesAfterLoss !== null ? String(cd.cooldownMinutesAfterLoss) : '';
  base.consecutiveLossThreshold =
    cd.consecutiveLossThreshold !== null ? String(cd.consecutiveLossThreshold) : '';
  base.consecutiveLossAction = cd.consecutiveLossAction;
  base.blockCounterIfPrimaryReserveUntouched = cd.blockCounterIfPrimaryReserveUntouched;
  base.enforcementMode = cd.enforcementMode;

  base.allowedMode = cfg.tradingModes.allowedMode;
  base.spreadTemplates = SPREAD_TYPES.map((t) => {
    const found = cfg.tradingModes.spreadTemplates.find((s) => s.templateType === t);
    return {
      templateType: t,
      enabled: found ? found.enabled : true,
      defaultLots: found ? String(found.defaultLots) : '1',
      lotSize: found ? String(found.lotSize) : '75',
      minRewardToRiskRatio:
        found?.minRewardToRiskRatio !== null && found?.minRewardToRiskRatio !== undefined
          ? String(found.minRewardToRiskRatio)
          : '',
      maxRiskPerSpreadAmount:
        found?.maxRiskPerSpreadAmount !== null && found?.maxRiskPerSpreadAmount !== undefined
          ? String(found.maxRiskPerSpreadAmount)
          : '',
    };
  });

  const pp = cfg.profitProtection;
  base.ppEnabled = pp.enabled;
  base.pnlMethodology = pp.pnlMethodology;
  base.activationThresholdMode = pp.activationThresholdMode;
  base.activationThresholdValue =
    pp.activationThresholdValue !== null ? String(pp.activationThresholdValue) : '';
  base.peakProfitLockPct = pp.peakProfitLockPct !== null ? String(pp.peakProfitLockPct) : '';
  base.fixedProfitFloor = pp.fixedProfitFloor !== null ? String(pp.fixedProfitFloor) : '';
  base.trailingDrawdownMode = pp.trailingDrawdownMode;
  base.trailingDrawdownValue =
    pp.trailingDrawdownValue !== null ? String(pp.trailingDrawdownValue) : '';
  base.stepwiseLocks = pp.stepwiseLocks.map((s) => ({
    triggerProfitAmount: String(s.triggerProfitAmount),
    lockedFloorAmount: String(s.lockedFloorAmount),
  }));

  const sr = cfg.strategyRules;
  base.preferredSetupsText = sr.preferredSetups.join(', ');
  base.entryChecklistText = sr.entryChecklist.join('\n');
  base.exitRulesText = sr.exitRules.join('\n');
  base.maxSlippageTolerancePct =
    sr.maxSlippageTolerancePct !== null ? String(sr.maxSlippageTolerancePct) : '';
  base.allowAveragingDown = sr.allowAveragingDown;

  return base;
}

const optNum = (s: string): number | null => {
  const t = s.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

const reqNum = (s: string): number => Number(s.trim() || '0');

export function buildConfigFromDraft(d: PlanDraft): TradingPlanConfig {
  const tradingCapital = reqNum(d.tradingCapital);
  const weeklyVal = optNum(d.weeklyMaxLossValue);
  const monthlyVal = optNum(d.monthlyMaxLossValue);

  const resolveLossAmount = (mode: ValueMode, val: number | null): number | null => {
    if (val === null) return null;
    if (mode === 'PERCENTAGE') {
      return Number(((tradingCapital * val) / 100).toFixed(2));
    }
    return Number(val.toFixed(2));
  };

  return {
    capitalRisk: {
      tradingCapital,
      capitalMode: d.capitalMode,
      riskPerTradeMode: d.riskPerTradeMode,
      riskPerTradeValue: reqNum(d.riskPerTradeValue),
      dailyMaxLossMode: d.dailyMaxLossMode,
      dailyMaxLossValue: reqNum(d.dailyMaxLossValue),
      maxTotalOpenRiskMode: d.maxTotalOpenRiskMode,
      maxTotalOpenRiskValue: reqNum(d.maxTotalOpenRiskValue),
      maxTradesPerDay: reqNum(d.maxTradesPerDay),
      maxOpenPositions: optNum(d.maxOpenPositions),
      maxConsecutiveLosses: optNum(d.maxConsecutiveLosses),
      weeklyMaxLossMode: d.weeklyMaxLossMode,
      weeklyMaxLossValue: weeklyVal,
      weeklyMaxLossAmount: resolveLossAmount(d.weeklyMaxLossMode, weeklyVal),
      monthlyMaxLossMode: d.monthlyMaxLossMode,
      monthlyMaxLossValue: monthlyVal,
      monthlyMaxLossAmount: resolveLossAmount(d.monthlyMaxLossMode, monthlyVal),
      costs: {
        brokeragePerOrder: reqNum(d.brokeragePerOrder),
        taxesAndChargesPct: reqNum(d.taxesAndChargesPct),
        slippagePct: reqNum(d.slippagePct),
        includeCostsInRisk: d.includeCostsInRisk,
      },
      session: {
        timezone: 'Asia/Kolkata',
        startTime: d.sessionStart,
        endTime: d.sessionEnd,
        enforceSessionWindow: d.enforceSessionWindow,
        resetTimeIST: d.resetTimeIST,
      },
    },
    primaryReserve: {
      enabled: d.reserveEnabled,
      reservedPctOfDailyBudget: reqNum(d.reservedPctOfDailyBudget),
      exploratoryPctOfDailyBudget: reqNum(d.exploratoryPctOfDailyBudget),
      unallocatedBufferPct: reqNum(d.unallocatedBufferPct),
      protectPrimaryReserve: d.protectPrimaryReserve,
      postLossBehavior: d.postLossBehavior,
      resetOnSessionStart: d.resetOnSessionStart,
    },
    counterDirectionalGuard: {
      enabled: d.counterEnabled,
      allowCounterDirectional: d.allowCounterDirectional,
      allowExperimental: d.allowExperimental,
      maxRiskPerCounterTradeMode: d.maxRiskPerCounterTradeMode,
      maxRiskPerCounterTradeValue: optNum(d.maxRiskPerCounterTradeValue),
      maxCounterTradesPerDay: optNum(d.maxCounterTradesPerDay),
      counterRiskBudgetMode: d.counterRiskBudgetMode,
      counterRiskBudgetValue: optNum(d.counterRiskBudgetValue),
      cooldownMinutesAfterLoss: optNum(d.cooldownMinutesAfterLoss),
      consecutiveLossThreshold: optNum(d.consecutiveLossThreshold),
      consecutiveLossAction: d.consecutiveLossAction,
      blockCounterIfPrimaryReserveUntouched: d.blockCounterIfPrimaryReserveUntouched,
      enforcementMode: d.enforcementMode,
    },
    tradingModes: {
      allowedMode: d.allowedMode,
      allowNakedShortOptions: false,
      spreadTemplates: d.spreadTemplates.map((t) => ({
        templateType: t.templateType,
        enabled: t.enabled,
        defaultLots: Math.max(1, Number(t.defaultLots) || 1),
        lotSize: Math.max(1, Number(t.lotSize) || 1),
        minRewardToRiskRatio: optNum(t.minRewardToRiskRatio),
        maxRiskPerSpreadAmount: optNum(t.maxRiskPerSpreadAmount),
      })),
    },
    profitProtection: {
      enabled: d.ppEnabled,
      pnlMethodology: d.pnlMethodology,
      activationThresholdMode: d.activationThresholdMode,
      activationThresholdValue: optNum(d.activationThresholdValue),
      peakProfitLockPct: optNum(d.peakProfitLockPct),
      fixedProfitFloor: optNum(d.fixedProfitFloor),
      trailingDrawdownMode: d.trailingDrawdownMode,
      trailingDrawdownValue: optNum(d.trailingDrawdownValue),
      stepwiseLocks: d.stepwiseLocks
        .filter((s) => s.triggerProfitAmount.trim() && s.lockedFloorAmount.trim())
        .map((s) => ({
          triggerProfitAmount: Number(s.triggerProfitAmount),
          lockedFloorAmount: Number(s.lockedFloorAmount),
        })),
    },
    strategyRules: {
      preferredSetups: d.preferredSetupsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      entryChecklist: d.entryChecklistText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      exitRules: d.exitRulesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      maxSlippageTolerancePct: optNum(d.maxSlippageTolerancePct),
      allowAveragingDown: d.allowAveragingDown,
    },
  };
}

export function TradingPlanBuilder({
  initialPlan,
  duplicateFrom = null,
  startWithExample = false,
  onSaved,
  onCancel,
}: {
  initialPlan: TradingPlan | null;
  duplicateFrom?: TradingPlan | null;
  startWithExample?: boolean;
  onSaved: () => Promise<void>;
  onCancel: () => void;
}) {
  const { notify } = useNotifications();
  const [tab, setTab] = useState<BuilderTab>('general');
  const [draft, setDraft] = useState<PlanDraft>(() => {
    if (initialPlan) return draftFromPlan(initialPlan);
    if (duplicateFrom) {
      const cloned = draftFromPlan(duplicateFrom);
      return {
        ...cloned,
        title: `${cloned.title} (Copy)`,
        status: 'DRAFT',
        isActive: false,
      };
    }
    if (startWithExample) return createEditableExampleDraft();
    return createBlankDraft();
  });
  const [preview, setPreview] = useState<PlanRiskBudgetSummary | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const buildPayload = () => ({
    planDate: draft.planDate,
    title: draft.title.trim(),
    planType: draft.planType,
    marketBias: draft.marketBias,
    status: draft.status,
    isActive: draft.isActive,
    instruments: draft.instrumentsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    rules: draft.rulesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean),
    notes: draft.notes,
    config: buildConfigFromDraft(draft),
  });

  const handlePreviewBudget = async () => {
    setValidationError(null);
    const payload = buildPayload();
    const parsed = tradingPlanSchema.safeParse(payload);
    if (!parsed.success) {
      setValidationError(
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' | ')
      );
      return;
    }
    try {
      const res = await apiClient.post<PlanRiskBudgetSummary>(
        '/trading-plans/preview',
        payload.config
      );
      setPreview(res);
    } catch (err) {
      setValidationError(err instanceof ApiClientError ? err.message : 'Preview failed');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    const payload = buildPayload();
    const parsed = tradingPlanSchema.safeParse(payload);
    if (!parsed.success) {
      setValidationError(
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' | ')
      );
      return;
    }

    setSaving(true);
    try {
      if (initialPlan) {
        await apiClient.put(`/trading-plans/${initialPlan.id}`, payload);
        notify({ title: 'Trading plan updated', variant: 'success' });
      } else {
        await apiClient.post('/trading-plans', payload);
        notify({ title: 'Trading plan saved', variant: 'success' });
      }
      await onSaved();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to save trading plan';
      setValidationError(msg);
      notify({ title: 'Save rejected', description: msg, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const reserveSum =
    (Number(draft.reservedPctOfDailyBudget) || 0) +
    (Number(draft.exploratoryPctOfDailyBudget) || 0) +
    (Number(draft.unallocatedBufferPct) || 0);
  const activeTabIndex = TABS.findIndex((t) => t.id === tab);

  return (
    <div className="space-y-6">
      {/* Header Row matching Stitch Trading Plan Builder */}
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 uppercase">
              {initialPlan ? `Edit Plan: ${initialPlan.title}` : 'Trading Plan Builder'}
            </h1>
            <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
              Interactive Setup
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            All financial parameters are user-configurable. Backend validates and enforces all risk
            rules prior to execution.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!initialPlan && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setDraft(createEditableExampleDraft());
                setValidationError(null);
              }}
            >
              <Pencil className="h-3.5 w-3.5 text-slate-500" />
              Load Editable Example
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Plans
          </Button>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Multi-Step Navigation Bar (Tabs 1 to 6) */}
        <nav
          aria-label="Plan Builder Steps"
          className="rounded-xl border border-slate-200/80 bg-white p-1.5 shadow-2xs"
        >
          <ol className="grid grid-cols-2 gap-1 md:grid-cols-6">
            {TABS.map((t, idx) => {
              const isActive = tab === t.id;
              const isCompleted = idx < activeTabIndex;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                      isActive
                        ? 'border border-blue-200/80 bg-blue-50/80 font-semibold text-blue-800 shadow-2xs'
                        : 'border border-transparent font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                        isActive
                          ? 'bg-blue-600 text-white shadow-2xs'
                          : isCompleted
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {isCompleted ? <Check className="h-3 w-3 stroke-[2.5]" /> : idx + 1}
                    </span>
                    <span className="truncate">{t.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {validationError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 shadow-2xs">
            {validationError}
          </div>
        )}

        {/* Main Form Card Container */}
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
          {tab === 'general' && (
            <div className="space-y-5 p-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Input
                  label="Plan Title"
                  value={draft.title}
                  onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                  placeholder="e.g. NIFTY Weekly Expiry Discipline"
                  required
                />
                <Input
                  label="Plan Date"
                  type="date"
                  value={draft.planDate}
                  onChange={(e) => setDraft((d) => ({ ...d, planDate: e.target.value }))}
                  required
                />
                <Select
                  label="Plan Type"
                  value={draft.planType}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, planType: e.target.value as PlanType }))
                  }
                >
                  <option value="DAILY">DAILY</option>
                  <option value="TEMPLATE">TEMPLATE</option>
                  <option value="SWING">SWING</option>
                </Select>
                <Select
                  label="Market Bias"
                  value={draft.marketBias}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, marketBias: e.target.value as MarketBias }))
                  }
                >
                  <option value="BULLISH">BULLISH</option>
                  <option value="BEARISH">BEARISH</option>
                  <option value="NEUTRAL">NEUTRAL</option>
                  <option value="VOLATILE">VOLATILE</option>
                </Select>
              </div>

              <div className="grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
                <Input
                  label="Watchlist Instruments (comma-separated)"
                  value={draft.instrumentsText}
                  onChange={(e) => setDraft((d) => ({ ...d, instrumentsText: e.target.value }))}
                  placeholder="NIFTY, BANKNIFTY, FINNIFTY"
                />
                <Input
                  label="Preferred Setups (comma-separated)"
                  value={draft.preferredSetupsText}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, preferredSetupsText: e.target.value }))
                  }
                  placeholder="ORB Breakout, VWAP Retest"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Entry Checklist (one per line)
                  </label>
                  <textarea
                    rows={3}
                    value={draft.entryChecklistText}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, entryChecklistText: e.target.value }))
                    }
                    className="rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 shadow-2xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Exit Rules (one per line)
                  </label>
                  <textarea
                    rows={3}
                    value={draft.exitRulesText}
                    onChange={(e) => setDraft((d) => ({ ...d, exitRulesText: e.target.value }))}
                    className="rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 shadow-2xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Core Plan Rules (one per line)
                  </label>
                  <textarea
                    rows={2}
                    value={draft.rulesText}
                    onChange={(e) => setDraft((d) => ({ ...d, rulesText: e.target.value }))}
                    className="rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 shadow-2xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Notes
                  </label>
                  <textarea
                    rows={2}
                    value={draft.notes}
                    onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
                    className="rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 shadow-2xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700 select-none">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  checked={draft.allowAveragingDown}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, allowAveragingDown: e.target.checked }))
                  }
                />
                Allow averaging down on losing positions (not recommended)
              </label>
            </div>
          )}

          {tab === 'capital' && (
            <div className="divide-y divide-slate-100">
              <div className="space-y-4 p-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Trading Capital (₹)"
                    type="number"
                    step="0.01"
                    unitPrefix="₹"
                    value={draft.tradingCapital}
                    onChange={(e) => setDraft((d) => ({ ...d, tradingCapital: e.target.value }))}
                    placeholder="Enter capital"
                    required
                  />
                  <Select
                    label="Capital Mode"
                    value={draft.capitalMode}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, capitalMode: e.target.value as CapitalMode }))
                    }
                  >
                    <option value="FIXED">FIXED</option>
                    <option value="COMPOUNDING">COMPOUNDING (Capital + Realized P&amp;L)</option>
                  </Select>
                </div>

                <div className="grid gap-4 sm:grid-cols-4">
                  <Input
                    label="Max Trades / Day"
                    type="number"
                    value={draft.maxTradesPerDay}
                    onChange={(e) => setDraft((d) => ({ ...d, maxTradesPerDay: e.target.value }))}
                    placeholder="e.g. 5"
                    required
                  />
                  <Input
                    label="Max Open Positions"
                    type="number"
                    rightLabel="Optional"
                    value={draft.maxOpenPositions}
                    onChange={(e) => setDraft((d) => ({ ...d, maxOpenPositions: e.target.value }))}
                    placeholder="Optional"
                  />
                  <Input
                    label="Max Consecutive Losses"
                    type="number"
                    rightLabel="Optional"
                    value={draft.maxConsecutiveLosses}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, maxConsecutiveLosses: e.target.value }))
                    }
                    placeholder="Optional"
                  />
                  <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-3 text-[11px] text-slate-600">
                    <div className="font-bold uppercase tracking-wider text-slate-700">
                      Methodology (IST)
                    </div>
                    <div className="mt-1 leading-relaxed text-slate-500">
                      Loss limits evaluate period realized P&amp;L + open drawdown without
                      double-counting.
                    </div>
                  </div>
                </div>
              </div>

              {/* Risk per Trade vs Max Open Risk */}
              <div className="grid gap-4 bg-slate-50/30 p-6 sm:grid-cols-2">
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        Risk per Trade (Single Trade Cap)
                      </span>
                      <Badge variant="info">Per Order</Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Maximum permitted risk on a single individual trade. Enforced independently per
                      order.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Select
                      label="Risk/Trade Mode"
                      value={draft.riskPerTradeMode}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, riskPerTradeMode: e.target.value as ValueMode }))
                      }
                    >
                      <option value="PERCENTAGE">%</option>
                      <option value="FIXED_AMOUNT">₹ Fixed</option>
                    </Select>
                    <Input
                      label="Risk/Trade Value"
                      type="number"
                      step="0.01"
                      unitPrefix={draft.riskPerTradeMode === 'FIXED_AMOUNT' ? '₹' : undefined}
                      unitSuffix={draft.riskPerTradeMode === 'PERCENTAGE' ? '%' : undefined}
                      value={draft.riskPerTradeValue}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, riskPerTradeValue: e.target.value }))
                      }
                      hint={
                        Number(draft.tradingCapital) > 0 && Number(draft.riskPerTradeValue) > 0
                          ? `= ${formatINR(
                              draft.riskPerTradeMode === 'PERCENTAGE'
                                ? (Number(draft.tradingCapital) * Number(draft.riskPerTradeValue)) /
                                    100
                                : Number(draft.riskPerTradeValue)
                            )}`
                          : undefined
                      }
                      required
                    />
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        Max Open Risk (Aggregate Portfolio Cap)
                      </span>
                      <Badge variant="neutral">Simultaneous</Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Maximum combined remaining risk across all simultaneously open positions (uses
                      current SL &amp; spreads).
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Select
                      label="Open Risk Mode"
                      value={draft.maxTotalOpenRiskMode}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          maxTotalOpenRiskMode: e.target.value as ValueMode,
                        }))
                      }
                    >
                      <option value="PERCENTAGE">%</option>
                      <option value="FIXED_AMOUNT">₹ Fixed</option>
                    </Select>
                    <Input
                      label="Max Open Risk"
                      type="number"
                      step="0.01"
                      unitPrefix={draft.maxTotalOpenRiskMode === 'FIXED_AMOUNT' ? '₹' : undefined}
                      unitSuffix={draft.maxTotalOpenRiskMode === 'PERCENTAGE' ? '%' : undefined}
                      value={draft.maxTotalOpenRiskValue}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, maxTotalOpenRiskValue: e.target.value }))
                      }
                      hint={
                        Number(draft.tradingCapital) > 0 && Number(draft.maxTotalOpenRiskValue) > 0
                          ? `= ${formatINR(
                              draft.maxTotalOpenRiskMode === 'PERCENTAGE'
                                ? (Number(draft.tradingCapital) *
                                    Number(draft.maxTotalOpenRiskValue)) /
                                    100
                                : Number(draft.maxTotalOpenRiskValue)
                            )}`
                          : undefined
                      }
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Independent Loss Limits */}
              <div className="grid gap-4 p-6 sm:grid-cols-3">
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                  <div>
                    <div className="text-xs font-bold text-slate-900">Daily Max Loss</div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Triggers daily lock on breach. Resets per IST session independently of
                      weekly/monthly totals.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Select
                      label="Daily Loss Mode"
                      value={draft.dailyMaxLossMode}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, dailyMaxLossMode: e.target.value as ValueMode }))
                      }
                    >
                      <option value="PERCENTAGE">%</option>
                      <option value="FIXED_AMOUNT">₹ Fixed</option>
                    </Select>
                    <Input
                      label="Daily Max Loss"
                      type="number"
                      step="0.01"
                      unitPrefix={draft.dailyMaxLossMode === 'FIXED_AMOUNT' ? '₹' : undefined}
                      unitSuffix={draft.dailyMaxLossMode === 'PERCENTAGE' ? '%' : undefined}
                      value={draft.dailyMaxLossValue}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, dailyMaxLossValue: e.target.value }))
                      }
                      hint={
                        Number(draft.tradingCapital) > 0 && Number(draft.dailyMaxLossValue) > 0
                          ? `= ${formatINR(
                              draft.dailyMaxLossMode === 'PERCENTAGE'
                                ? (Number(draft.tradingCapital) * Number(draft.dailyMaxLossValue)) /
                                    100
                                : Number(draft.dailyMaxLossValue)
                            )}`
                          : undefined
                      }
                      required
                    />
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                  <div>
                    <div className="text-xs font-bold text-slate-900">Weekly Max Loss</div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Independent IST Mon–Sun limit. Not derived from daily loss; unaffected by daily
                      reset.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Select
                      label="Weekly Loss Mode"
                      value={draft.weeklyMaxLossMode}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, weeklyMaxLossMode: e.target.value as ValueMode }))
                      }
                    >
                      <option value="PERCENTAGE">%</option>
                      <option value="FIXED_AMOUNT">₹ Fixed</option>
                    </Select>
                    <Input
                      label="Weekly Max Loss"
                      type="number"
                      step="0.01"
                      unitPrefix={draft.weeklyMaxLossMode === 'FIXED_AMOUNT' ? '₹' : undefined}
                      unitSuffix={draft.weeklyMaxLossMode === 'PERCENTAGE' ? '%' : undefined}
                      value={draft.weeklyMaxLossValue}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, weeklyMaxLossValue: e.target.value }))
                      }
                      placeholder="Optional"
                      hint={
                        Number(draft.tradingCapital) > 0 && Number(draft.weeklyMaxLossValue) > 0
                          ? `= ${formatINR(
                              draft.weeklyMaxLossMode === 'PERCENTAGE'
                                ? (Number(draft.tradingCapital) *
                                    Number(draft.weeklyMaxLossValue)) /
                                    100
                                : Number(draft.weeklyMaxLossValue)
                            )}`
                          : undefined
                      }
                    />
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                  <div>
                    <div className="text-xs font-bold text-slate-900">Monthly Max Loss</div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Independent IST calendar month limit. Not derived from daily/weekly limits.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Select
                      label="Monthly Loss Mode"
                      value={draft.monthlyMaxLossMode}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          monthlyMaxLossMode: e.target.value as ValueMode,
                        }))
                      }
                    >
                      <option value="PERCENTAGE">%</option>
                      <option value="FIXED_AMOUNT">₹ Fixed</option>
                    </Select>
                    <Input
                      label="Monthly Max Loss"
                      type="number"
                      step="0.01"
                      unitPrefix={draft.monthlyMaxLossMode === 'FIXED_AMOUNT' ? '₹' : undefined}
                      unitSuffix={draft.monthlyMaxLossMode === 'PERCENTAGE' ? '%' : undefined}
                      value={draft.monthlyMaxLossValue}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, monthlyMaxLossValue: e.target.value }))
                      }
                      placeholder="Optional"
                      hint={
                        Number(draft.tradingCapital) > 0 && Number(draft.monthlyMaxLossValue) > 0
                          ? `= ${formatINR(
                              draft.monthlyMaxLossMode === 'PERCENTAGE'
                                ? (Number(draft.tradingCapital) *
                                    Number(draft.monthlyMaxLossValue)) /
                                    100
                                : Number(draft.monthlyMaxLossValue)
                            )}`
                          : undefined
                      }
                    />
                  </div>
                </div>
              </div>

              {/* Costs & Session */}
              <div className="space-y-4 p-6">
                <div className="grid gap-4 sm:grid-cols-4">
                  <Input
                    label="Brokerage / Order (₹)"
                    type="number"
                    step="0.01"
                    unitPrefix="₹"
                    value={draft.brokeragePerOrder}
                    onChange={(e) => setDraft((d) => ({ ...d, brokeragePerOrder: e.target.value }))}
                  />
                  <Input
                    label="Taxes & Charges (%)"
                    type="number"
                    step="0.001"
                    unitSuffix="%"
                    value={draft.taxesAndChargesPct}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, taxesAndChargesPct: e.target.value }))
                    }
                  />
                  <Input
                    label="Slippage Assumption (%)"
                    type="number"
                    step="0.01"
                    unitSuffix="%"
                    value={draft.slippagePct}
                    onChange={(e) => setDraft((d) => ({ ...d, slippagePct: e.target.value }))}
                  />
                  <label className="flex cursor-pointer items-center gap-2 pt-5 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      checked={draft.includeCostsInRisk}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, includeCostsInRisk: e.target.checked }))
                      }
                    />
                    Include costs in trade risk
                  </label>
                </div>

                <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-4">
                  <Input
                    label="Session Start (IST)"
                    value={draft.sessionStart}
                    onChange={(e) => setDraft((d) => ({ ...d, sessionStart: e.target.value }))}
                    placeholder="09:15"
                  />
                  <Input
                    label="Session End (IST)"
                    value={draft.sessionEnd}
                    onChange={(e) => setDraft((d) => ({ ...d, sessionEnd: e.target.value }))}
                    placeholder="15:30"
                  />
                  <Input
                    label="Daily Reset (IST)"
                    value={draft.resetTimeIST}
                    onChange={(e) => setDraft((d) => ({ ...d, resetTimeIST: e.target.value }))}
                    placeholder="09:00"
                  />
                  <label className="flex cursor-pointer items-center gap-2 pt-5 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      checked={draft.enforceSessionWindow}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, enforceSessionWindow: e.target.checked }))
                      }
                    />
                    Enforce session window
                  </label>
                </div>
              </div>
            </div>
          )}

          {tab === 'reserve' && (
            <div className="divide-y divide-slate-100">
              <div className="flex items-center justify-between bg-slate-50/30 p-6">
                <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold text-slate-900 select-none">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    checked={draft.reserveEnabled}
                    onChange={(e) => setDraft((d) => ({ ...d, reserveEnabled: e.target.checked }))}
                  />
                  <span>Enable Primary Setup Risk Reserve Protection</span>
                  {draft.reserveEnabled && <Badge variant="success">Protected</Badge>}
                </label>
              </div>

              <div className="space-y-4 p-6">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Input
                    label="Primary Setup Reserve (%)"
                    type="number"
                    step="1"
                    unitSuffix="%"
                    value={draft.reservedPctOfDailyBudget}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, reservedPctOfDailyBudget: e.target.value }))
                    }
                    placeholder="e.g. 70"
                  />
                  <Input
                    label="Exploratory / Counter Budget (%)"
                    type="number"
                    step="1"
                    unitSuffix="%"
                    value={draft.exploratoryPctOfDailyBudget}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, exploratoryPctOfDailyBudget: e.target.value }))
                    }
                    placeholder="e.g. 20"
                  />
                  <Input
                    label="Unallocated Buffer (%)"
                    type="number"
                    step="1"
                    unitSuffix="%"
                    value={draft.unallocatedBufferPct}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, unallocatedBufferPct: e.target.value }))
                    }
                    placeholder="e.g. 10"
                  />
                </div>

                <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-600">
                      Total Daily Risk Budget Allocated
                    </span>
                    <Badge variant={reserveSum <= 100 ? 'success' : 'danger'}>
                      {reserveSum.toFixed(0)}% / 100%
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    When protected, Counter-Directional and Experimental trades can only consume the
                    Exploratory budget and never touch the Primary Setup Reserve.
                  </p>
                </div>

                <div className="grid gap-4 pt-1 sm:grid-cols-2">
                  <Select
                    label="Post-Loss Reserve Handling"
                    value={draft.postLossBehavior}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        postLossBehavior: e.target.value as PostLossReserveBehavior,
                      }))
                    }
                  >
                    <option value="KEEP_LOCKED_RESERVE">Keep Protected Reserve Intact</option>
                    <option value="SCALE_DOWN_PROPORTIONALLY">
                      Scale Budgets Proportionally After Losses
                    </option>
                  </Select>
                  <div className="space-y-2.5 pt-4 text-xs font-medium text-slate-700">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        checked={draft.protectPrimaryReserve}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, protectPrimaryReserve: e.target.checked }))
                        }
                      />
                      Exploratory trades cannot consume primary reserve
                    </label>
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        checked={draft.resetOnSessionStart}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, resetOnSessionStart: e.target.checked }))
                        }
                      />
                      Reset reserve counters on new IST trading session
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'counter' && (
            <div className="divide-y divide-slate-100">
              <div className="flex flex-wrap gap-6 bg-slate-50/30 p-6 text-xs font-semibold text-slate-800">
                <label className="flex cursor-pointer items-center gap-2.5 select-none">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    checked={draft.counterEnabled}
                    onChange={(e) => setDraft((d) => ({ ...d, counterEnabled: e.target.checked }))}
                  />
                  Enable Counter-Directional / Impulse Guard
                </label>
                <label className="flex cursor-pointer items-center gap-2.5 select-none">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    checked={draft.allowCounterDirectional}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, allowCounterDirectional: e.target.checked }))
                    }
                  />
                  Allow Counter-Directional Trades
                </label>
                <label className="flex cursor-pointer items-center gap-2.5 select-none">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    checked={draft.allowExperimental}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, allowExperimental: e.target.checked }))
                    }
                  />
                  Allow Experimental Trades
                </label>
              </div>

              <div className="space-y-5 p-6">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <Select
                      label="Counter Risk Mode"
                      value={draft.maxRiskPerCounterTradeMode}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          maxRiskPerCounterTradeMode: e.target.value as ValueMode,
                        }))
                      }
                    >
                      <option value="PERCENTAGE">%</option>
                      <option value="FIXED_AMOUNT">₹ Fixed</option>
                    </Select>
                    <Input
                      label="Max Risk / Counter"
                      type="number"
                      step="0.01"
                      unitPrefix={
                        draft.maxRiskPerCounterTradeMode === 'FIXED_AMOUNT' ? '₹' : undefined
                      }
                      unitSuffix={draft.maxRiskPerCounterTradeMode === 'PERCENTAGE' ? '%' : undefined}
                      value={draft.maxRiskPerCounterTradeValue}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, maxRiskPerCounterTradeValue: e.target.value }))
                      }
                    />
                  </div>

                  <Input
                    label="Max Counter Trades / Day"
                    type="number"
                    value={draft.maxCounterTradesPerDay}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, maxCounterTradesPerDay: e.target.value }))
                    }
                  />

                  <div className="grid grid-cols-2 gap-2.5">
                    <Select
                      label="Counter Budget Mode"
                      value={draft.counterRiskBudgetMode}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          counterRiskBudgetMode: e.target.value as CounterBudgetMode,
                        }))
                      }
                    >
                      <option value="PERCENTAGE_OF_DAILY">% Daily</option>
                      <option value="FIXED_AMOUNT">₹ Fixed</option>
                    </Select>
                    <Input
                      label="Counter Budget"
                      type="number"
                      step="0.01"
                      unitPrefix={
                        draft.counterRiskBudgetMode === 'FIXED_AMOUNT' ? '₹' : undefined
                      }
                      unitSuffix={
                        draft.counterRiskBudgetMode === 'PERCENTAGE_OF_DAILY' ? '%' : undefined
                      }
                      value={draft.counterRiskBudgetValue}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, counterRiskBudgetValue: e.target.value }))
                      }
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-4">
                  <Input
                    label="Cooldown After Loss (Min)"
                    type="number"
                    value={draft.cooldownMinutesAfterLoss}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, cooldownMinutesAfterLoss: e.target.value }))
                    }
                  />
                  <Input
                    label="Consecutive Loss Threshold"
                    type="number"
                    value={draft.consecutiveLossThreshold}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, consecutiveLossThreshold: e.target.value }))
                    }
                  />
                  <Select
                    label="Consecutive Loss Action"
                    value={draft.consecutiveLossAction}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        consecutiveLossAction: e.target.value as ConsecutiveLossAction,
                      }))
                    }
                  >
                    <option value="NONE">NONE</option>
                    <option value="WARN">WARN</option>
                    <option value="BLOCK_COUNTER_ONLY">BLOCK_COUNTER_ONLY</option>
                    <option value="LOCK_SESSION">LOCK_SESSION</option>
                  </Select>
                  <Select
                    label="Guard Enforcement"
                    value={draft.enforcementMode}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        enforcementMode: e.target.value as GuardEnforcementMode,
                      }))
                    }
                  >
                    <option value="BLOCK">BLOCK (Strict)</option>
                    <option value="WARN">WARN (Advisory)</option>
                  </Select>
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700 select-none">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    checked={draft.blockCounterIfPrimaryReserveUntouched}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        blockCounterIfPrimaryReserveUntouched: e.target.checked,
                      }))
                    }
                  />
                  Require at least one Primary Setup trade before allowing Counter-Directional trades
                </label>
              </div>
            </div>
          )}

          {tab === 'modes' && (
            <div className="divide-y divide-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-50/30 p-6">
                <div className="w-72">
                  <Select
                    label="Allowed Trading Mode"
                    value={draft.allowedMode}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        allowedMode: e.target.value as TradingModeAllowed,
                      }))
                    }
                  >
                    <option value="OPTIONS_BUYING">Options Buying Only</option>
                    <option value="DEFINED_RISK_SELLING">Defined-Risk Spreads Only</option>
                    <option value="BOTH">Both (Buying &amp; Defined-Risk Spreads)</option>
                  </Select>
                </div>
                <Badge variant="danger">Naked Short Options: Permanently Blocked</Badge>
              </div>

              <div className="space-y-3 p-6">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Defined-Risk Spread Templates
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  {draft.spreadTemplates.map((tpl, idx) => (
                    <div
                      key={tpl.templateType}
                      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/40 p-4"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">
                          {tpl.templateType.replace(/_/g, ' ')}
                        </span>
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                            checked={tpl.enabled}
                            onChange={(e) =>
                              setDraft((d) => {
                                const next = [...d.spreadTemplates];
                                next[idx] = { ...tpl, enabled: e.target.checked };
                                return { ...d, spreadTemplates: next };
                              })
                            }
                          />
                          Enabled
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <Input
                          label="Default Lots"
                          type="number"
                          value={tpl.defaultLots}
                          onChange={(e) =>
                            setDraft((d) => {
                              const next = [...d.spreadTemplates];
                              next[idx] = { ...tpl, defaultLots: e.target.value };
                              return { ...d, spreadTemplates: next };
                            })
                          }
                        />
                        <Input
                          label="Lot Size"
                          type="number"
                          value={tpl.lotSize}
                          onChange={(e) =>
                            setDraft((d) => {
                              const next = [...d.spreadTemplates];
                              next[idx] = { ...tpl, lotSize: e.target.value };
                              return { ...d, spreadTemplates: next };
                            })
                          }
                        />
                        <Input
                          label="Min R:R Ratio"
                          type="number"
                          step="0.1"
                          value={tpl.minRewardToRiskRatio}
                          onChange={(e) =>
                            setDraft((d) => {
                              const next = [...d.spreadTemplates];
                              next[idx] = { ...tpl, minRewardToRiskRatio: e.target.value };
                              return { ...d, spreadTemplates: next };
                            })
                          }
                          placeholder="Optional"
                        />
                        <Input
                          label="Max Risk / Spread (₹)"
                          type="number"
                          step="1"
                          unitPrefix="₹"
                          value={tpl.maxRiskPerSpreadAmount}
                          onChange={(e) =>
                            setDraft((d) => {
                              const next = [...d.spreadTemplates];
                              next[idx] = { ...tpl, maxRiskPerSpreadAmount: e.target.value };
                              return { ...d, spreadTemplates: next };
                            })
                          }
                          placeholder="Optional"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'protection' && (
            <div className="divide-y divide-slate-100">
              {/* Header Row matching Stitch screen.png */}
              <div className="flex flex-col justify-between gap-4 bg-slate-50/30 p-6 sm:flex-row sm:items-center">
                <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-900 select-none">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    checked={draft.ppEnabled}
                    onChange={(e) => setDraft((d) => ({ ...d, ppEnabled: e.target.checked }))}
                  />
                  <span>Enable Plan Profit Protection</span>
                  {draft.ppEnabled && (
                    <span className="inline-flex items-center rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                      Guarded
                    </span>
                  )}
                </label>

                <div className="flex items-center gap-3">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    P&amp;L Methodology
                  </label>
                  <div className="min-w-[200px]">
                    <Select
                      aria-label="P&L Methodology"
                      value={draft.pnlMethodology}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          pnlMethodology: e.target.value as PnlMethodology,
                        }))
                      }
                    >
                      <option value="NET_AFTER_COSTS">Net P&amp;L (After Costs)</option>
                      <option value="GROSS">Gross P&amp;L</option>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Parameter Configuration Grid */}
              <div className="p-6">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-6">
                  <Select
                    label="Activation Mode"
                    value={draft.activationThresholdMode}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        activationThresholdMode: e.target.value as ValueMode,
                      }))
                    }
                  >
                    <option value="PERCENTAGE">% (Percentage)</option>
                    <option value="FIXED_AMOUNT">₹ (Fixed Amount)</option>
                  </Select>

                  <Input
                    label="Activation"
                    rightLabel="Trigger"
                    type="number"
                    step="0.01"
                    unitPrefix={draft.activationThresholdMode === 'FIXED_AMOUNT' ? '₹' : undefined}
                    unitSuffix={draft.activationThresholdMode === 'PERCENTAGE' ? '%' : undefined}
                    value={draft.activationThresholdValue}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, activationThresholdValue: e.target.value }))
                    }
                    placeholder="e.g. 2"
                  />

                  <Input
                    label="Peak Profit Lock (%)"
                    rightLabel="%"
                    type="number"
                    step="1"
                    unitSuffix="%"
                    value={draft.peakProfitLockPct}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, peakProfitLockPct: e.target.value }))
                    }
                    placeholder="e.g. 60"
                  />

                  <Input
                    label="Fixed Profit Floor (₹)"
                    rightLabel="Optional"
                    type="number"
                    step="1"
                    unitPrefix="₹"
                    value={draft.fixedProfitFloor}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, fixedProfitFloor: e.target.value }))
                    }
                    placeholder="Optional floor"
                  />

                  <Select
                    label="Trailing Mode"
                    value={draft.trailingDrawdownMode}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        trailingDrawdownMode: e.target.value as ValueMode,
                      }))
                    }
                  >
                    <option value="PERCENTAGE">% (Percentage)</option>
                    <option value="FIXED_AMOUNT">₹ (Fixed Amount)</option>
                  </Select>

                  <Input
                    label="Trailing DD"
                    rightLabel="Limit"
                    type="number"
                    step="0.01"
                    unitPrefix={draft.trailingDrawdownMode === 'FIXED_AMOUNT' ? '₹' : undefined}
                    unitSuffix={draft.trailingDrawdownMode === 'PERCENTAGE' ? '%' : undefined}
                    value={draft.trailingDrawdownValue}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, trailingDrawdownValue: e.target.value }))
                    }
                    placeholder="e.g. 0.6"
                  />
                </div>

                {/* Parameters Helper Guide */}
                <div className="mt-4 flex items-center gap-2 rounded-lg border border-slate-200/70 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                  <Info className="h-4 w-4 shrink-0 text-blue-600" />
                  <span>
                    Once session profit reaches{' '}
                    <strong className="font-mono-nums text-slate-800">
                      {draft.activationThresholdValue || '—'}
                      {draft.activationThresholdMode === 'PERCENTAGE' ? '%' : ' ₹'}
                    </strong>
                    , PTRM locks{' '}
                    <strong className="font-mono-nums text-slate-800">
                      {draft.peakProfitLockPct || '—'}%
                    </strong>{' '}
                    of peak gains, trailing with a{' '}
                    <strong className="font-mono-nums text-slate-800">
                      {draft.trailingDrawdownValue || '—'}
                      {draft.trailingDrawdownMode === 'PERCENTAGE' ? '%' : ' ₹'}
                    </strong>{' '}
                    drawdown tolerance.
                  </span>
                </div>
              </div>

              {/* Stepwise Profit Locks */}
              <div className="bg-slate-50/20 p-6">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Stepwise Profit Locks</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Configure progressive tiers that systematically ratchet locked gains as
                      targets are achieved.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        stepwiseLocks: [
                          ...d.stepwiseLocks,
                          { triggerProfitAmount: '', lockedFloorAmount: '' },
                        ],
                      }))
                    }
                  >
                    <Plus className="h-3.5 w-3.5 text-blue-600" />
                    Add Step
                  </Button>
                </div>

                {draft.stepwiseLocks.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
                    No stepwise lock tiers configured. Click Add Step to define a tier.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xs">
                    <div className="divide-y divide-slate-100">
                      {draft.stepwiseLocks.map((step, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-end gap-3 px-4 py-3 hover:bg-slate-50/60"
                        >
                          <div className="flex items-center gap-2 pb-2 text-xs font-semibold text-slate-800 sm:w-28">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                idx % 2 === 0 ? 'bg-emerald-500' : 'bg-blue-500'
                              }`}
                            />
                            <span>Tier {idx + 1}</span>
                          </div>
                          <div className="min-w-[160px] flex-1">
                            <Input
                              label="When Peak Reaches (₹)"
                              type="number"
                              unitPrefix="₹"
                              value={step.triggerProfitAmount}
                              onChange={(e) =>
                                setDraft((d) => {
                                  const next = [...d.stepwiseLocks];
                                  next[idx] = { ...step, triggerProfitAmount: e.target.value };
                                  return { ...d, stepwiseLocks: next };
                                })
                              }
                            />
                          </div>
                          <div className="min-w-[160px] flex-1">
                            <Input
                              label="Lock Minimum Floor (₹)"
                              type="number"
                              unitPrefix="₹"
                              value={step.lockedFloorAmount}
                              onChange={(e) =>
                                setDraft((d) => {
                                  const next = [...d.stepwiseLocks];
                                  next[idx] = { ...step, lockedFloorAmount: e.target.value };
                                  return { ...d, stepwiseLocks: next };
                                })
                              }
                            />
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            aria-label={`Remove Tier ${idx + 1}`}
                            onClick={() =>
                              setDraft((d) => ({
                                ...d,
                                stepwiseLocks: d.stepwiseLocks.filter((_, i) => i !== idx),
                              }))
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Risk Budget Preview & Pre-Save Summary */}
              <div className="bg-slate-50/40 p-6">
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
                  <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <BarChart3 className="h-4 w-4 text-slate-700" />
                        <h3 className="text-sm font-bold text-slate-900">
                          Risk Budget Preview &amp; Pre-Save Summary
                        </h3>
                      </div>
                      <p className="text-xs text-slate-500">
                        Backend Risk Engine validates all independent caps and reserve allocations.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void handlePreviewBudget()}
                    >
                      Compute Backend Risk Preview
                    </Button>
                  </div>

                  {preview && (
                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Daily Loss Budget
                        </div>
                        <div className="mt-1 font-mono-nums text-sm font-bold text-slate-900">
                          {formatINR(preview.dailyLossBudget)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Weekly Loss Budget
                        </div>
                        <div className="mt-1 font-mono-nums text-sm font-bold text-slate-900">
                          {preview.weeklyLossBudget !== null
                            ? formatINR(preview.weeklyLossBudget)
                            : 'Unconfigured'}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Monthly Loss Budget
                        </div>
                        <div className="mt-1 font-mono-nums text-sm font-bold text-slate-900">
                          {preview.monthlyLossBudget !== null
                            ? formatINR(preview.monthlyLossBudget)
                            : 'Unconfigured'}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Max Risk / Trade
                        </div>
                        <div className="mt-1 font-mono-nums text-sm font-bold text-slate-900">
                          {formatINR(preview.maxRiskPerTradeAmount)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Max Total Open Risk
                        </div>
                        <div className="mt-1 font-mono-nums text-sm font-bold text-slate-900">
                          {formatINR(preview.maxTotalOpenRiskAmount)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Primary Setup Reserve
                        </div>
                        <div className="mt-1 font-mono-nums text-sm font-bold text-emerald-600">
                          {formatINR(preview.primaryReservedBudget)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Exploratory Budget
                        </div>
                        <div className="mt-1 font-mono-nums text-sm font-bold text-amber-600">
                          {formatINR(preview.exploratoryBudget)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Rule Validation Status
                        </div>
                        <div className="mt-1 flex items-center gap-1 text-sm font-bold text-emerald-600">
                          <Check className="h-4 w-4 stroke-[2.5]" />
                          <span>PASSED CHECKS</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Form Footer Action Bar */}
          <div className="flex flex-col justify-between gap-4 bg-white p-6 sm:flex-row sm:items-center">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700 select-none">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                checked={draft.isActive}
                onChange={(e) => setDraft((d) => ({ ...d, isActive: e.target.checked }))}
              />
              Activate this Trading Plan immediately upon saving
            </label>

            <div className="flex items-center gap-4">
              <span className="font-mono-nums text-xs font-medium text-slate-400">
                Tab {activeTabIndex + 1} of {TABS.length}
              </span>
              <div className="flex items-center gap-2.5">
                <Button type="button" variant="secondary" onClick={onCancel}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {saving ? 'Saving Plan...' : 'Save Trading Plan'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

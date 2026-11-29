import type { OptionType, OrderSide } from './trading';

export type ValueMode = 'FIXED_AMOUNT' | 'PERCENTAGE';
export type CounterBudgetMode = 'FIXED_AMOUNT' | 'PERCENTAGE_OF_DAILY';
export type CapitalMode = 'FIXED' | 'COMPOUNDING';
export type TradeClassification = 'PRIMARY_SETUP' | 'COUNTER_DIRECTIONAL' | 'EXPERIMENTAL';
export type TradingModeAllowed = 'OPTIONS_BUYING' | 'DEFINED_RISK_SELLING' | 'BOTH';
export type SpreadStrategyType =
  | 'BULL_CALL_SPREAD'
  | 'BEAR_CALL_SPREAD'
  | 'BULL_PUT_SPREAD'
  | 'BEAR_PUT_SPREAD';
export type StrategyType =
  | 'OPTIONS_BUYING'
  | SpreadStrategyType
  | 'FUTURES'
  | 'EQUITY';
export type PostLossReserveBehavior = 'KEEP_LOCKED_RESERVE' | 'SCALE_DOWN_PROPORTIONALLY';
export type ConsecutiveLossAction = 'NONE' | 'WARN' | 'BLOCK_COUNTER_ONLY' | 'LOCK_SESSION';
export type GuardEnforcementMode = 'BLOCK' | 'WARN';
export type PnlMethodology = 'NET_AFTER_COSTS' | 'GROSS';

export interface TradingCostsConfig {
  brokeragePerOrder: number;
  taxesAndChargesPct: number;
  slippagePct: number;
  includeCostsInRisk: boolean;
}

export interface TradingSessionConfig {
  timezone: 'Asia/Kolkata';
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  enforceSessionWindow: boolean;
  resetTimeIST: string; // HH:mm
}

export interface CapitalRiskConfig {
  tradingCapital: number;
  capitalMode: CapitalMode;
  riskPerTradeMode: ValueMode;
  riskPerTradeValue: number;
  dailyMaxLossMode: ValueMode;
  dailyMaxLossValue: number;
  maxTotalOpenRiskMode: ValueMode;
  maxTotalOpenRiskValue: number;
  maxTradesPerDay: number;
  maxOpenPositions: number | null;
  maxConsecutiveLosses: number | null;
  weeklyMaxLossMode?: ValueMode;
  weeklyMaxLossValue?: number | null;
  weeklyMaxLossAmount: number | null;
  monthlyMaxLossMode?: ValueMode;
  monthlyMaxLossValue?: number | null;
  monthlyMaxLossAmount: number | null;
  costs: TradingCostsConfig;
  session: TradingSessionConfig;
}

export interface PrimaryReserveConfig {
  enabled: boolean;
  reservedPctOfDailyBudget: number;
  exploratoryPctOfDailyBudget: number;
  unallocatedBufferPct: number;
  protectPrimaryReserve: boolean;
  postLossBehavior: PostLossReserveBehavior;
  resetOnSessionStart: boolean;
}

export interface CounterDirectionalGuardConfig {
  enabled: boolean;
  allowCounterDirectional: boolean;
  allowExperimental: boolean;
  maxRiskPerCounterTradeMode: ValueMode;
  maxRiskPerCounterTradeValue: number | null;
  maxCounterTradesPerDay: number | null;
  counterRiskBudgetMode: CounterBudgetMode;
  counterRiskBudgetValue: number | null;
  cooldownMinutesAfterLoss: number | null;
  consecutiveLossThreshold: number | null;
  consecutiveLossAction: ConsecutiveLossAction;
  blockCounterIfPrimaryReserveUntouched: boolean;
  enforcementMode: GuardEnforcementMode;
}

export interface SpreadTemplateConfig {
  templateType: SpreadStrategyType;
  enabled: boolean;
  defaultLots: number;
  lotSize: number;
  minRewardToRiskRatio: number | null;
  maxRiskPerSpreadAmount: number | null;
}

export interface TradingModesConfig {
  allowedMode: TradingModeAllowed;
  allowNakedShortOptions: false;
  spreadTemplates: SpreadTemplateConfig[];
}

export interface StepwiseProfitLock {
  triggerProfitAmount: number;
  lockedFloorAmount: number;
}

export interface ProfitProtectionPlanConfig {
  enabled: boolean;
  pnlMethodology: PnlMethodology;
  activationThresholdMode: ValueMode;
  activationThresholdValue: number | null;
  peakProfitLockPct: number | null;
  fixedProfitFloor: number | null;
  trailingDrawdownMode: ValueMode;
  trailingDrawdownValue: number | null;
  stepwiseLocks: StepwiseProfitLock[];
}

export interface StrategyRulesConfig {
  preferredSetups: string[];
  entryChecklist: string[];
  exitRules: string[];
  maxSlippageTolerancePct: number | null;
  allowAveragingDown: boolean;
}

export interface TradingPlanConfig {
  capitalRisk: CapitalRiskConfig;
  primaryReserve: PrimaryReserveConfig;
  counterDirectionalGuard: CounterDirectionalGuardConfig;
  tradingModes: TradingModesConfig;
  profitProtection: ProfitProtectionPlanConfig;
  strategyRules: StrategyRulesConfig;
}

export interface SpreadLegInput {
  symbol: string;
  optionType: Extract<OptionType, 'CE' | 'PE'>;
  side: OrderSide;
  strikePrice: number;
  expiryDate: string;
  price: number;
  quantity: number;
  lotSize: number;
}

export interface SpreadCalculationResult {
  valid: boolean;
  strategyType: SpreadStrategyType;
  maxLoss: number;
  maxProfit: number;
  rewardToRiskRatio: number | null;
  netPremiumPerUnit: number;
  isCreditSpread: boolean;
  estimatedCosts: number;
  totalRiskWithCosts: number;
  errors: string[];
}

export interface PlanRiskBudgetSummary {
  effectiveCapital: number;
  dailyLossBudget: number;
  weeklyLossBudget: number | null;
  monthlyLossBudget: number | null;
  maxRiskPerTradeAmount: number;
  maxTotalOpenRiskAmount: number;
  primaryReservedBudget: number;
  primaryConsumedRisk: number;
  primaryAvailableRisk: number;
  exploratoryBudget: number;
  exploratoryConsumedRisk: number;
  exploratoryAvailableRisk: number;
  unallocatedBufferBudget: number;
  currentOpenRisk: number;
}

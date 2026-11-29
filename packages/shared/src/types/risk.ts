import type { TradingMode, OrderSide, ExchangeSegment, OptionType } from './trading';
import type {
  SpreadLegInput,
  StrategyType,
  TradeClassification,
} from './plan';

export interface TradingRiskProfile {
  id: string;
  userId: string;
  profileName: string;
  tradingMode: TradingMode;
  baseCurrency: string;
  capitalAllocated: number | null;
  maxDailyLossPct: number | null;
  maxDailyLossAbs: number | null;
  maxRiskPerTradePct: number | null;
  maxOpenPositions: number | null;
  maxTradesPerDay: number | null;
  profitLockEnabled: boolean;
  profitLockTriggerPct: number | null;
  trailingDrawdownPct: number | null;
  customRules: Record<string, unknown>;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RiskEvaluationInput {
  tradingMode: TradingMode;
  tradeClassification?: TradeClassification;
  strategyType?: StrategyType;
  symbol: string;
  exchange: ExchangeSegment;
  instrumentType: OptionType;
  side: OrderSide;
  quantity: number;
  lotSize?: number;
  entryPrice: number;
  stopLossPrice?: number;
  spreadLegs?: SpreadLegInput[];
  currentOpenPositionsCount: number;
  currentOpenRiskAmount?: number;
  currentOpenUnrealizedPnl?: number;
  tradesExecutedToday: number;
  counterTradesExecutedToday?: number;
  consecutiveLosses?: number;
  lastLossAt?: string | null;
  cooldownUntil?: string | null;
  realizedPnlToday: number;
  cumulativeRealizedPnl?: number;
  peakRealizedPnlToday?: number;
  weeklyRealizedPnl?: number;
  monthlyRealizedPnl?: number;
  primaryRiskConsumed?: number;
  counterRiskConsumed?: number;
  experimentalRiskConsumed?: number;
  stepwiseLockedFloor?: number | null;
  profitLockTriggered?: boolean;
  dailyLossLocked?: boolean;
  weeklyLossLocked?: boolean;
  monthlyLossLocked?: boolean;
  evaluatedAtIso?: string;
}

export interface ProfitProtectionEvaluation {
  enabled: boolean;
  triggerThresholdAmount: number | null;
  trailingFloorAmount: number | null;
  fixedFloorAmount?: number | null;
  peakPctFloorAmount?: number | null;
  stepwiseFloorAmount?: number | null;
  effectiveFloorAmount?: number | null;
  triggered: boolean;
  reason: string | null;
}

export interface RiskViolation {
  rule: string;
  message: string;
  limitValue?: number | string;
  actualValue?: number | string;
}

export interface RiskEvaluationResult {
  allowed: boolean;
  mode: TradingMode;
  estimatedRiskAmount: number | null;
  estimatedCostsAmount?: number;
  violations: RiskViolation[];
  warnings: string[];
  evaluatedAt: string;
}

import type {
  PlanRiskBudgetSummary,
  SpreadLegInput,
  StrategyType,
  TradeClassification,
  TradingPlanConfig,
} from './plan';

export type TradingMode = 'PAPER' | 'LIVE';

export type ExchangeSegment = 'NSE_FO' | 'BSE_FO' | 'NSE_EQ' | 'MCX_FO';
export type OptionType = 'CE' | 'PE' | 'FUT' | 'EQ';
export type OrderSide = 'BUY' | 'SELL';
export type OrderType = 'MARKET' | 'LIMIT' | 'SL' | 'SL_M';
export type ProductType = 'NRML' | 'MIS' | 'CNC';
export type OrderStatus = 'PENDING' | 'FILLED' | 'CANCELLED' | 'REJECTED';
export type MarketBias = 'BULLISH' | 'BEARISH' | 'NEUTRAL' | 'VOLATILE';
export type PlanStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
export type PlanType = 'DAILY' | 'TEMPLATE' | 'SWING';
export type RuleAdherence = 'FOLLOWED' | 'MINOR_DEVIATION' | 'BROKEN';

export interface InstrumentRef {
  symbol: string;
  exchange: ExchangeSegment;
  instrumentType: OptionType;
  strikePrice?: number;
  expiryDate?: string;
  lotSize: number;
  brokerToken?: string;
}

export interface TradingPlan {
  id: string;
  userId: string;
  riskProfileId: string | null;
  planDate: string;
  title: string;
  planType: PlanType;
  marketBias: MarketBias;
  instruments: string[];
  rules: string[];
  status: PlanStatus;
  isActive: boolean;
  version: number;
  config: TradingPlanConfig | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaperOrder {
  id: string;
  userId: string;
  riskProfileId: string | null;
  tradingPlanId: string | null;
  adaptiveRecommendationId: string | null;
  tradingMode: 'PAPER';
  tradeClassification: TradeClassification;
  strategyType: StrategyType;
  exchange: ExchangeSegment;
  symbol: string;
  instrumentType: OptionType;
  strikePrice: number | null;
  expiryDate: string | null;
  side: OrderSide;
  orderType: OrderType;
  quantity: number;
  lotSize: number;
  limitPrice: number | null;
  stopLossPrice: number | null;
  filledPrice: number | null;
  estimatedRiskAmount: number;
  estimatedCostsAmount: number;
  spreadLegs: SpreadLegInput[] | null;
  status: OrderStatus;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaperPosition {
  id: string;
  userId: string;
  riskProfileId: string | null;
  tradingPlanId: string | null;
  tradeClassification: TradeClassification;
  strategyType: StrategyType;
  symbol: string;
  exchange: ExchangeSegment;
  instrumentType: OptionType;
  strikePrice: number | null;
  expiryDate: string | null;
  side: OrderSide;
  quantity: number;
  lotSize: number;
  averagePrice: number;
  lastPrice: number;
  stopLossPrice: number | null;
  targetPrice: number | null;
  estimatedRiskAmount: number;
  estimatedCostsAmount: number;
  spreadLegs: SpreadLegInput[] | null;
  unrealizedPnl: number;
  realizedPnl: number;
  isOpen: boolean;
  openedAt: string;
  closedAt: string | null;
}

export interface JournalEntry {
  id: string;
  userId: string;
  paperOrderId: string | null;
  paperPositionId?: string | null;
  setupId?: string | null;
  entryDate: string;
  title: string | null;
  setupTag: string | null;
  emotionTag: string | null;
  ruleAdherence: RuleAdherence;
  pnlSnapshot: number | null;
  marketContext?: string | null;
  userReasoning?: string | null;
  plannedEntry?: number | null;
  plannedSl?: number | null;
  plannedTarget?: number | null;
  whatWentRight?: string | null;
  whatWentWrong?: string | null;
  lessonsLearned?: string | null;
  linkedRuleIds?: string[];
  linkedHypothesisIds?: string[];
  behaviorTags?: string[];
  notes: string;
  aiFeedback: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailyRiskSnapshot {
  tradeDate: string;
  realizedPnl: number;
  peakRealizedPnl: number;
  tradesCount: number;
  counterTradesCount: number;
  consecutiveLosses: number;
  lastLossAt: string | null;
  cooldownUntil: string | null;
  primaryRiskConsumed: number;
  counterRiskConsumed: number;
  experimentalRiskConsumed: number;
  stepwiseLockedFloor: number | null;
  profitLockTriggered: boolean;
  dailyLossLocked: boolean;
  lockedReason: string | null;
  updatedAt: string;
}

export interface DashboardSummary {
  tradingMode: 'PAPER';
  activeProfile: {
    id: string;
    profileName: string;
    capitalAllocated: number | null;
    maxDailyLossPct: number | null;
    maxDailyLossAbs: number | null;
    maxTradesPerDay: number | null;
    maxOpenPositions: number | null;
    profitLockEnabled: boolean;
    profitLockTriggerPct: number | null;
    trailingDrawdownPct: number | null;
  } | null;
  activePlan: {
    id: string;
    title: string;
    planType: PlanType;
    marketBias: MarketBias;
    version: number;
    config: TradingPlanConfig | null;
  } | null;
  budgetSummary: PlanRiskBudgetSummary | null;
  dailyRisk: DailyRiskSnapshot;
  openPositionsCount: number;
  unrealizedPnl: number;
  totalClosedTrades: number;
  winRatePct: number | null;
  equityCurve: Array<{
    label: string;
    cumulativePnl: number;
  }>;
  recentOrders: PaperOrder[];
}

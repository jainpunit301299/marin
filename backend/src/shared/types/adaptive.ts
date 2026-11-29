import type {
  SpreadLegInput,
  StrategyType,
  TradeClassification,
} from './plan';
import type {
  ExchangeSegment,
  OptionType,
  OrderSide,
  TradingMode,
} from './trading';
import type { RiskEvaluationResult } from './risk';

export type AdaptiveRiskMode = 'CONSERVATIVE' | 'BALANCED' | 'AGGRESSIVE' | 'CUSTOM';

export type TradeDecision =
  | 'ACCEPT'
  | 'REDUCE_POSITION_SIZE'
  | 'WAIT_MODIFY_SETUP'
  | 'REJECT';

export type DataReliability =
  | 'INSUFFICIENT_SAMPLE'
  | 'LOW_CONFIDENCE'
  | 'MODERATE_CONFIDENCE'
  | 'ESTABLISHED';

export interface AdaptiveScalingRules {
  conservativeMultiplier: number;
  balancedMultiplier: number;
  aggressiveMaxMultiplier: number;
  streakPenaltyPerLossPct: number;
  lowSampleCapMultiplier: number;
  negativeExpectancyCapMultiplier: number;
}

export interface AdaptiveRiskSettings {
  id: string;
  userId: string;
  riskMode: AdaptiveRiskMode;
  minReliableSampleSize: number;
  minRequiredRrDefault: number;
  customRiskMultiplier: number;
  reduceSizeDrawdownPct: number;
  scalingRules: AdaptiveScalingRules;
  updatedAt: string;
}

export interface PerformanceBucket {
  key: string;
  label: string;
  sampleSize: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRatePct: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  grossPnl: number;
  totalCosts: number;
  netPnl: number;
  realizedExpectancy: number | null;
  profitFactor: number | null;
  avgRMultiple: number | null;
  maxConsecutiveLosses: number;
  currentLosingStreak: number;
  maxDrawdown: number;
  reliability: DataReliability;
  reliabilityWarning: string | null;
}

export interface PersonalPerformanceReport {
  minReliableSampleSize: number;
  overall: PerformanceBucket;
  byStrategy: PerformanceBucket[];
  byClassification: PerformanceBucket[];
  bySession: PerformanceBucket[];
  bySetupTag: PerformanceBucket[];
  byTradingMode: PerformanceBucket[];
  generatedAt: string;
}

export interface AdaptiveEvaluateInput {
  tradingMode: TradingMode;
  tradingPlanId?: string | null;
  tradeClassification: TradeClassification;
  strategyType: StrategyType;
  exchange: ExchangeSegment;
  symbol: string;
  instrumentType: OptionType;
  side: OrderSide;
  quantity: number;
  lotSize: number;
  entryPrice: number;
  stopLossPrice?: number | null;
  targetPrice?: number | null;
  setupTag?: string | null;
  spreadLegs?: SpreadLegInput[];
  riskModeOverride?: AdaptiveRiskMode;
}

export interface TargetSuggestion {
  label: string;
  price: number;
  rrMultiple: number;
  isMathematicalSuggestion: boolean;
}

export interface AdaptiveRecommendation {
  recommendationId: string;
  algorithmVersion: string;
  decision: TradeDecision;
  riskMode: AdaptiveRiskMode;
  reasons: string[];
  warnings: string[];
  entryPrice: number;
  stopLossPrice: number | null;
  userTargetPrice: number | null;
  riskPerUnit: number;
  suggestedRiskAmount: number;
  userEnteredRiskAmount: number;
  suggestedQuantity: number;
  suggestedLots: number;
  userQuantity: number;
  userLots: number;
  lotSize: number;
  suggestedTargetPrice: number | null;
  suggestedTargets: TargetSuggestion[];
  targetMethodologyLabel: 'MATHEMATICAL_SUGGESTION' | 'SPREAD_STRUCTURE';
  minimumRequiredRr: number;
  proposedRrAfterCosts: number | null;
  breakevenWinRatePct: number | null;
  potentialGrossProfit: number | null;
  potentialNetProfit: number | null;
  potentialNetLoss: number;
  estimatedCosts: number;
  spreadBreakevens: number[];
  historicalSetupWinRatePct: number | null;
  historicalSetupSampleSize: number;
  historicalStrategyExpectancy: number | null;
  dataReliability: DataReliability;
  remainingDailyRiskBudget: number | null;
  remainingClassificationBudget: number | null;
  remainingOpenRiskCapacity: number | null;
  riskProfileUsed: string;
  hardGateEvaluation: RiskEvaluationResult;
  generatedAt: string;
}

export interface RecommendationSnapshotRecord {
  id: string;
  userId: string;
  tradingPlanId: string | null;
  paperOrderId: string | null;
  algorithmVersion: string;
  riskMode: AdaptiveRiskMode;
  decision: TradeDecision;
  inputs: Record<string, unknown>;
  outputs: AdaptiveRecommendation;
  reasons: string[];
  userAcceptedSuggestion: boolean | null;
  linkedOrderStatus: string | null;
  linkedPositionPnl: number | null;
  createdAt: string;
}

export interface RecommendationOutcomesSummary {
  totalRecommendations: number;
  byDecision: Record<TradeDecision, number>;
  linkedOrdersCount: number;
  acceptedSuggestionCount: number;
  overriddenSuggestionCount: number;
  realizedPnlWhenFollowed: number;
  realizedPnlWhenOverridden: number;
  recentSnapshots: RecommendationSnapshotRecord[];
}

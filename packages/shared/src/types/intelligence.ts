import type { AdaptiveRiskMode } from './adaptive';
import type { AIProviderId } from './ai';
import type { StrategyType, TradeClassification } from './plan';
import type { ExchangeSegment, MarketBias, OptionType, OrderSide, RuleAdherence } from './trading';

export type ScreenshotCategory =
  | 'BEFORE_ENTRY'
  | 'ENTRY'
  | 'DURING_TRADE'
  | 'EXIT'
  | 'POST_TRADE';

export interface TradeScreenshot {
  id: string;
  userId: string;
  journalEntryId: string | null;
  paperPositionId: string | null;
  category: ScreenshotCategory;
  mimeType: string;
  imageDataUrl: string;
  caption: string | null;
  createdAt: string;
}

export interface AnalyticsFilterQuery {
  fromDate?: string;
  toDate?: string;
  tradingPlanId?: string;
  strategyType?: StrategyType;
  tradeClassification?: TradeClassification;
  modeCategory?: 'OPTIONS_BUYING' | 'DEFINED_RISK_SELLING';
  direction?: 'BULLISH' | 'BEARISH';
  outcome?: 'WIN' | 'LOSS';
  riskMode?: AdaptiveRiskMode;
}

export interface AnalyticsDashboardKPIs {
  closedTradesCount: number;
  openTradesCount: number;
  winningTrades: number;
  losingTrades: number;
  breakevenTrades: number;
  winRatePct: number | null;
  grossProfit: number;
  grossLoss: number;
  netRealizedPnl: number;
  unrealizedOpenPnl: number;
  totalTradingCosts: number;
  avgProfitPerWin: number | null;
  avgLossPerLoss: number | null;
  profitFactor: number | null;
  expectancyPerTrade: number | null;
  avgRMultiple: number | null;
  actualAverageRr: number | null;
  plannedAverageRr: number | null;
  maxDrawdown: number;
  maxDrawdownPct: number | null;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  avgHoldingDurationMinutes: number | null;
}

export interface EquityCurvePoint {
  tradeId: string;
  symbol: string;
  date: string;
  tradePnl: number;
  cumulativePnl: number;
  peakPnl: number;
  drawdown: number;
  drawdownPct: number | null;
}

export interface DailyEquityPoint {
  date: string;
  tradesCount: number;
  dayNetPnl: number;
  cumulativePnl: number;
  peakPnl: number;
  drawdown: number;
}

export interface DrawdownRecoveryPeriod {
  peakDate: string;
  troughDate: string;
  recoveredDate: string | null;
  maxDrawdownAmount: number;
  tradesToRecover: number | null;
}

export interface GivebackSummary {
  tradesWithGivebackData: number;
  totalPeakUnrealizedProfit: number;
  totalActualBookedProfit: number;
  totalGivebackAmount: number;
  avgGivebackPct: number | null;
  postProfitLockTriggersCount: number;
  givebackAfterProfitLock: number;
  methodologyNote: string;
}

export interface AnalyticsDimensionRow {
  key: string;
  label: string;
  tradesCount: number;
  wins: number;
  losses: number;
  winRatePct: number | null;
  netPnl: number;
  grossPnl: number;
  totalCosts: number;
  expectancy: number | null;
  profitFactor: number | null;
  avgRMultiple: number | null;
  tradeIds: string[];
}

export interface AnalyticsTradeRow {
  id: string;
  symbol: string;
  exchange: ExchangeSegment;
  instrumentType: OptionType;
  side: OrderSide;
  quantity: number;
  lotSize: number;
  strategyType: StrategyType;
  tradeClassification: TradeClassification;
  tradingPlanId: string | null;
  tradingPlanTitle: string | null;
  riskMode: AdaptiveRiskMode | null;
  directionBias: 'BULLISH' | 'BEARISH';
  averagePrice: number;
  exitPrice: number;
  stopLossPrice: number | null;
  targetPrice: number | null;
  plannedRisk: number;
  actualRisk: number;
  grossPnl: number;
  tradingCosts: number;
  netPnl: number;
  rMultiple: number | null;
  plannedRr: number | null;
  actualRr: number | null;
  holdingDurationMinutes: number | null;
  slDiscipline: 'RESPECTED' | 'EXCEEDED_SL' | 'NO_SL';
  targetOutcome: 'HIT_TARGET' | 'PREMATURE_EXIT' | 'STOPPED_OUT' | 'NO_TARGET';
  openedAt: string;
  closedAt: string;
  setupTag: string | null;
  ruleAdherence: RuleAdherence | null;
}

export interface TradeDrillDownDetail {
  trade: AnalyticsTradeRow;
  journalEntries: Array<{
    id: string;
    entryDate: string;
    title: string | null;
    setupTag: string | null;
    emotionTag: string | null;
    ruleAdherence: RuleAdherence;
    marketContext: string | null;
    userReasoning: string | null;
    whatWentRight: string | null;
    whatWentWrong: string | null;
    lessonsLearned: string | null;
    notes: string;
    behaviorTags: string[];
  }>;
  screenshots: TradeScreenshot[];
  riskSnapshot: Record<string, unknown> | null;
  profitProtectionEvents: Array<{ timestamp: string; action: string; metadata: Record<string, unknown> }>;
  ruleViolations: Array<{ timestamp: string; action: string; metadata: Record<string, unknown> }>;
  aiFeedbackHistory: AIFeedbackRecord[];
}

export interface AdvancedAnalyticsReport {
  filtersApplied: AnalyticsFilterQuery;
  kpis: AnalyticsDashboardKPIs;
  equityCurve: EquityCurvePoint[];
  dailyEquityCurve: DailyEquityPoint[];
  recoveryPeriods: DrawdownRecoveryPeriod[];
  giveback: GivebackSummary;
  breakdowns: {
    buyingVsSelling: AnalyticsDimensionRow[];
    byStrategy: AnalyticsDimensionRow[];
    byClassification: AnalyticsDimensionRow[];
    byDirection: AnalyticsDimensionRow[];
    byDayOfWeek: AnalyticsDimensionRow[];
    bySession: AnalyticsDimensionRow[];
    byRiskMode: AnalyticsDimensionRow[];
    bySetup: AnalyticsDimensionRow[];
    slDiscipline: AnalyticsDimensionRow[];
    targetAchievement: AnalyticsDimensionRow[];
    ruleViolationsCount: number;
    lossRecoveryStats: {
      totalLosingStreaks: number;
      maxLosingStreak: number;
      avgTradesToRecover: number | null;
    };
  };
  trades: AnalyticsTradeRow[];
  generatedAt: string;
}

// ---------- MODULE 2: TRADING DNA ----------

export type TradingRuleCategory =
  | 'ENTRY'
  | 'EXIT'
  | 'RISK'
  | 'SETUP'
  | 'MARKET_CONDITION'
  | 'BEHAVIOURAL'
  | 'COUNTER_DIRECTIONAL'
  | 'PROFIT_PROTECTION';

export type RuleApprovalStatus = 'DRAFT' | 'APPROVED' | 'REJECTED' | 'DEPRECATED';

export interface TradingRule {
  id: string;
  userId: string;
  ruleGroupId: string;
  title: string;
  description: string;
  category: TradingRuleCategory;
  conditions: string[];
  setupId: string | null;
  strategyType: StrategyType | null;
  isActive: boolean;
  approvalStatus: RuleApprovalStatus;
  version: number;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TradingSetup {
  id: string;
  userId: string;
  name: string;
  description: string;
  direction: MarketBias;
  entryConditions: string;
  confirmationConditions: string;
  invalidations: string;
  stopLossMethodology: string;
  targetMethodology: string;
  preferredMarketConditions: string;
  avoidConditions: string;
  associatedStrategies: StrategyType[];
  associatedRuleIds: string[];
  referenceImages: string[];
  notes: string;
  performanceStats?: {
    sampleSize: number;
    winRatePct: number | null;
    expectancy: number | null;
    avgRMultiple: number | null;
    netPnl: number;
  };
  createdAt: string;
  updatedAt: string;
}

export type DnaLearningCategory =
  | 'STATISTICAL_OBSERVATION'
  | 'UNVERIFIED_HYPOTHESIS'
  | 'COMMON_MISTAKE'
  | 'SUCCESSFUL_PATTERN'
  | 'EXPERIMENT';

export type DnaLearningStatus = 'ACTIVE' | 'TESTING' | 'PROMOTED_TO_RULE' | 'ARCHIVED';

export interface DnaLearningItem {
  id: string;
  userId: string;
  learningCategory: DnaLearningCategory;
  title: string;
  description: string;
  sourceType: 'USER' | 'SYSTEM_INFERRED' | 'AI_SUGGESTED';
  status: DnaLearningStatus;
  supportingTradeIds: string[];
  metrics: Record<string, unknown>;
  sampleSize: number;
  confidenceLabel: string | null;
  userCorrected: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InferredBehaviourSignal {
  behaviourKey: string;
  label: string;
  description: string;
  isInferred: true;
  supportingTradeIds: string[];
  occurrences: number;
  confidence: 'LOW' | 'MODERATE' | 'HIGH';
}

export interface TradingDnaOverview {
  verifiedRules: TradingRule[];
  draftOrInactiveRules: TradingRule[];
  setups: TradingSetup[];
  learningItems: DnaLearningItem[];
  inferredBehaviours: InferredBehaviourSignal[];
  stats: {
    approvedRulesCount: number;
    setupsCount: number;
    observationsCount: number;
    hypothesesCount: number;
    mistakesCount: number;
    experimentsCount: number;
  };
}

// ---------- MODULE 3: AI TRADING COACH ----------

export type CoachAnalysisType =
  | 'TRADE_COACH'
  | 'DAILY_REVIEW'
  | 'WEEKLY_REVIEW'
  | 'BEHAVIOURAL_ANALYSIS'
  | 'PATTERN_DISCOVERY'
  | 'JOURNAL_REVIEW';

export type FeedbackDecisionStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'MODIFIED';
export type PatternStatus = 'UNVERIFIED' | 'TESTING' | 'APPROVED' | 'REJECTED';

export interface AIFeedbackRecord {
  id: string;
  userId: string;
  providerId: AIProviderId;
  modelId: string;
  analysisType: CoachAnalysisType;
  targetRefId: string | null;
  reviewPeriod: string | null;
  inputSnapshot: Record<string, unknown>;
  feedbackText: string;
  structuredRecommendations: Record<string, unknown>;
  userResponse: string | null;
  decisionStatus: FeedbackDecisionStatus;
  linkedRuleIds: string[];
  linkedLearningIds: string[];
  version: number;
  screenshotAnalysisStatus?: 'INCLUDED' | 'NO_SCREENSHOTS' | 'UNSUPPORTED_BY_PROVIDER';
  createdAt: string;
  updatedAt: string;
}

export interface AIDiscoveredPattern {
  id: string;
  userId: string;
  feedbackId: string | null;
  title: string;
  description: string;
  supportingTradeIds: string[];
  sampleSize: number;
  metrics: Record<string, unknown>;
  confidenceNotes: string;
  status: PatternStatus;
  userNotes: string | null;
  relatedExperimentId: string | null;
  discoveredAt: string;
  updatedAt: string;
}
